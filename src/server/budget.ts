import type { D1Database } from "@cloudflare/workers-types";

// Integer microdollars. Price per 1M tokens, standard service, no tools.
// https://developers.openai.com/api/docs/models/gpt-6-luna
export const model = "gpt-6-luna";
export const outputLimit = 4096;
const inputLimit = 400000;
export function monthlyCap(value?: string) {
	return value && /^[1-9][0-9]{0,5}$/.test(value)
		? Number(value) * 1_000_000
		: 0;
}
const cost = (input: number, output: number) =>
	Math.ceil(
		input > 272000 ? (input + output * 3) / 4 : (input + output * 4) / 8,
	);
// Keep the existing hold for uncertain outcomes, including oversized inputs.
export const reservation = 318432;
// Rows from before migration 0003 remain in the monthly sum. Only new
// reservations carry reliable timing for the cooldown.
const eligibility = `WITH clock AS (
 SELECT unixepoch() AS now, strftime('%Y-%m','now') AS month
), pending AS (
 SELECT started, (caller=?1 OR network=?2) AS related
 FROM ai_usage, clock
 WHERE ai_usage.month=clock.month AND settled=0 AND started IS NOT NULL
), waits AS (
 SELECT max(started) + CASE WHEN count(*)>=5 THEN 604800
 WHEN count(*)>=3 THEN 86400 WHEN count(*)>=2 THEN 600 ELSE 0 END AS until
 FROM pending WHERE related
 UNION ALL
 SELECT max(started)+600 FROM pending WHERE started>unixepoch()-600 HAVING count(*)>=6
)
SELECT CASE
 WHEN NOT EXISTS (SELECT 1 FROM accounts WHERE scope=?3 AND expires>now) THEN -1
 WHEN EXISTS (SELECT 1 FROM ai_usage WHERE id=?4) THEN -2
 WHEN clock.month<>strftime('%Y-%m','now','+120 seconds') THEN 120
 WHEN (SELECT coalesce(sum(amount),0) FROM ai_usage WHERE ai_usage.month=clock.month)>?5 THEN -3
 ELSE max(0,coalesce((SELECT max(until) FROM waits),0)-now)
 END AS delay, now, month FROM clock`;

export async function admit(
	db: D1Database,
	id: string,
	scope: string,
	cap: number,
	caller: string,
	network: string,
) {
	const args = [caller, network, scope, id, cap - reservation] as const;
	const row = await db
		.prepare(`INSERT INTO ai_usage (id,month,amount,caller,network,started)
 SELECT ?4,month,?6,?1,?2,now FROM (${eligibility}) WHERE delay=0
 ON CONFLICT(id) DO NOTHING RETURNING amount`)
		.bind(...args, reservation)
		.first();
	if (row) return;
	// Diagnostic only. No request may be sent based on this later read.
	const delay = await db
		.prepare(eligibility)
		.bind(...args)
		.first<number>("delay");
	if (delay === -1) return new Response(null, { status: 401 });
	if (delay === -2)
		return Response.json({ reason: "duplicate" }, { status: 409 });
	if (delay === -3) return Response.json({ reason: "budget" }, { status: 429 });
	return Response.json(
		{ reason: "cooldown", seconds: Math.max(1, delay ?? 1) },
		{ status: 429 },
	);
}
export async function settle(
	db: D1Database,
	id: string,
	input: number,
	output: number,
) {
	if (
		!Number.isSafeInteger(input) ||
		!Number.isSafeInteger(output) ||
		input < 1 ||
		input > inputLimit ||
		output < 0 ||
		output > outputLimit
	)
		return;
	await finalize(db, id, cost(input, output));
}
export async function finalize(
	db: D1Database,
	id: string,
	amount: number,
	outcome = "usage",
) {
	await db
		.prepare(
			"UPDATE ai_usage SET amount=?,outcome=?,settled=1,caller=NULL,network=NULL WHERE id=? AND settled=0",
		)
		.bind(amount, outcome, id)
		.run();
}
