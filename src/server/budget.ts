import type { D1Database } from "@cloudflare/workers-types";

// Integer microdollars. Price per 1M tokens, standard service, no tools.
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
export const model = "gpt-5.4-mini-2026-03-17";
export const outputLimit = 4096;
const inputLimit = 400000;
export function monthlyCap(value?: string) {
	return value && /^[1-9][0-9]{0,5}$/.test(value)
		? Number(value) * 1_000_000
		: 0;
}
const cost = (input: number, output: number) =>
	Math.ceil((input * 3 + output * 18) / 4);
export const reservation = cost(inputLimit, outputLimit);
export async function reserve(
	db: D1Database,
	id: string,
	scope: string,
	cap: number,
	caller: string,
	network: string,
) {
	const row = await db
		.prepare(`INSERT INTO ai_usage (id,month,amount,caller,network)
 SELECT ?,strftime('%Y-%m','now'),?,?,?
 WHERE EXISTS (SELECT 1 FROM accounts WHERE scope=? AND expires>unixepoch())
 AND strftime('%Y-%m','now')=strftime('%Y-%m','now','+120 seconds')
 AND (SELECT count(*) FROM ai_usage WHERE month=strftime('%Y-%m','now')
 AND settled=0 AND (caller=? OR network=?))<2
 AND (SELECT coalesce(sum(amount),0) FROM ai_usage WHERE month=strftime('%Y-%m','now'))<=?
 ON CONFLICT(id) DO NOTHING RETURNING amount`)
		.bind(
			id,
			reservation,
			caller,
			network,
			scope,
			caller,
			network,
			cap - reservation,
		)
		.first();
	return !!row;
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
export async function finalize(db: D1Database, id: string, amount: number) {
	await db
		.prepare(
			"UPDATE ai_usage SET amount=?,settled=1,caller=NULL,network=NULL WHERE id=? AND settled=0",
		)
		.bind(amount, id)
		.run();
}
