import {
	createHash,
	generateKeyPairSync,
	randomBytes,
	sign,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test } from "vitest";
import { upload } from "../domain/document";
import { snapshot, termId } from "../domain/term";
import { admit, model, monthlyCap, reservation, settle } from "./budget";
import { extract } from "./extract";
import { type Bindings, live } from "./live";

async function reserve(...args: Parameters<typeof admit>) {
	return !(await admit(...args));
}
const host = "school.snkisk.com",
	origin = `https://${host}`;
const app = live(origin);
let mf: Miniflare, env: Bindings;
beforeEach(async () => {
	mf = new Miniflare({
		modules: true,
		script: "export default {}",
		d1Databases: ["DB"],
	});
	const DB = await mf.getD1Database("DB");
	const schema =
		readFileSync(
			new URL("../../migrations/0002_ai_usage.sql", import.meta.url),
			"utf8",
		) +
		readFileSync(
			new URL("../../migrations/0001_school.sql", import.meta.url),
			"utf8",
		);
	const migration = readFileSync(
		new URL("../../migrations/0003_import_recovery.sql", import.meta.url),
		"utf8",
	);
	await DB.batch(
		(schema + migration)
			.split(";")
			.filter((q) => q.trim())
			.map((q) => DB.prepare(q)),
	);
	env = {
		DB,
		ASSETS: { fetch: async () => new Response("html") },
		AUTH_LIMIT: { limit: async () => ({ success: true }) },
	};
});
afterEach(async () => {
	await mf.dispose();
});

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest();
const encode = (b: Uint8Array) => Buffer.from(b).toString("base64url");
// In-memory ES256 authenticator for the test origin. Exercise the real verifier.
function device() {
	const { publicKey, privateKey } = generateKeyPairSync("ec", {
		namedCurve: "P-256",
	});
	const { x = "", y = "" } = publicKey.export({ format: "jwk" });
	const key = isoCBOR.encode(
		new Map<number, number | Uint8Array>([
			[1, 2],
			[3, -7],
			[-1, 1],
			[-2, Buffer.from(x, "base64url")],
			[-3, Buffer.from(y, "base64url")],
		]),
	);
	const raw = randomBytes(32),
		id = encode(raw);
	return (challenge: string, register: boolean) => {
		const client = Buffer.from(
			JSON.stringify({
				type: register ? "webauthn.create" : "webauthn.get",
				origin,
				challenge,
			}),
		);
		const clientDataJSON = encode(client);
		const data = Buffer.concat([
			sha(host),
			Buffer.from([register ? 69 : 5, 0, 0, 0, register ? 0 : 1]),
		]);
		const authData = Buffer.concat([
			data,
			Buffer.alloc(17),
			Buffer.from([raw.length]),
			raw,
			key,
		]);
		const response = register
			? {
					clientDataJSON,
					attestationObject: encode(
						isoCBOR.encode(
							new Map<string, string | Uint8Array | Map<string, string>>([
								["fmt", "none"],
								["attStmt", new Map<string, string>()],
								["authData", authData],
							]),
						),
					),
				}
			: {
					clientDataJSON,
					authenticatorData: encode(data),
					signature: encode(
						sign("sha256", Buffer.concat([data, sha(client)]), privateKey),
					),
				};
		return { id, rawId: id, type: "public-key", response };
	};
}
type Session = { cookie: string; scope: string };
function request(
	path: string,
	method = "GET",
	s?: Session,
	body: unknown = {},
	source = origin,
	semester = termId,
) {
	return app.request(
		`${origin}/api/${path}`,
		{
			method,
			headers: {
				Origin: source,
				"Content-Type": "application/json",
				"X-School-Local": "1",
				"X-School-Term": semester,
				Cookie: s?.cookie ?? "",
				"X-School-Scope": s?.scope ?? "",
			},
			body: method === "GET" ? undefined : JSON.stringify(body),
		},
		env,
	);
}
function cookie(r: Response) {
	const value = r.headers.get("set-cookie") ?? "";
	expect(value).toContain("HttpOnly");
	expect(value).toContain("Secure");
	expect(value).toContain("SameSite=Strict");
	return value.split(";")[0];
}
async function begin(mode: string) {
	const res = await request(`auth/${mode}/options`, "POST");
	expect(res.status).toBe(200);
	const { challenge } = (await res.json()) as { challenge: string };
	return { challenge, cookie: cookie(res), scope: "" };
}
async function enter(authenticator = device(), register = true) {
	const mode = register ? "register" : "login";
	const options = await begin(mode);
	const result = await request(
		`auth/${mode}/verify`,
		"POST",
		options,
		authenticator(options.challenge, register),
	);
	expect(result.status).toBe(200);
	const { scope } = (await result.json()) as { scope: string };
	return { cookie: cookie(result), scope };
}
async function read(s: Session) {
	const res = await request("term", "GET", s);
	expect(res.status).toBe(200);
	expect(res.headers.get("cache-control")).toBe("no-store");
	return snapshot.parse(await res.json());
}
test("only the current session sees a learner's records, including after relogin and deletion", async () => {
	const key = device(),
		a = await enter(key),
		b = await enter();
	const value = {
		id: crypto.randomUUID(),
		name: "Example",
		requiredUnits: 10,
		scheduledUnits: 7,
		exemptionLimit: 4,
	};
	const change = {
		id: termId,
		version: 0,
		requestId: crypto.randomUUID(),
		change: { kind: "addSubject", value },
	};
	expect(
		(await request("term", "PUT", { ...b, scope: a.scope }, change)).status,
	).toBe(401);
	expect((await request("term", "PUT", a, change)).status).toBe(200);
	expect((await request("term", "PUT", a, change)).status).toBe(409);
	expect((await read(b)).data.subjects).toEqual([]);
	const id = "2027-spring";
	const newSubject = { ...value, name: "English", credits: 3 };
	const create = {
		...change,
		id,
		change: { kind: "addSubject", value: newSubject },
	};
	expect((await request("term", "PUT", a, create)).status).toBe(400);
	const results = await Promise.all(
		[1, 2].map(() => request("term", "PUT", a, create, origin, id)),
	);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	const get = async (s: Session) =>
		snapshot.parse(
			await (await request("term", "GET", s, {}, origin, id)).json(),
		);
	expect((await get(a)).data).toMatchObject({
		subjects: [newSubject],
		recent: [{ version: 1, kind: "addSubject" }],
	});
	expect((await get(b)).data.subjects).toEqual([]);
	expect((await request("term", "PUT", b, create, origin, id)).status).toBe(
		200,
	);
	expect((await read(a)).data.subjects).toEqual([value]);
	expect(
		(await request("term", "GET", a, {}, origin, "other:2027-spring")).status,
	).toBe(400);
	const next = await enter(key, false);
	expect((await request("session", "GET", a)).status).toBe(401);
	expect((await read(next)).data.subjects).toEqual([value]);
	expect((await request("account", "DELETE", next)).status).toBe(204);
	expect((await request("term", "GET", next)).status).toBe(401);
	expect(
		await env.DB.prepare("SELECT count(*) AS n FROM terms").first("n"),
	).toBe(2);
	expect((await get(b)).data.subjects).toEqual([newSubject]);
	expect((await read(b)).version).toBe(0);
	expect((await request("logout", "POST", b)).status).toBe(204);
	expect((await request("session", "GET", b)).status).toBe(401);
});
test("challenges are purpose-bound, expire and cannot be reused after a failed verification", async () => {
	const opt = await begin("register"),
		d = device(),
		verify = "auth/register/verify";
	expect((await request("auth/login/verify", "POST", opt)).status).toBe(401);
	expect((await request(verify, "POST", opt, d("wrong", true))).status).toBe(
		401,
	);
	expect(
		(await request(verify, "POST", opt, d(opt.challenge, true))).status,
	).toBe(401);
	const stale = await begin("register");
	await env.DB.prepare("UPDATE challenges SET expires=0").run();
	expect(
		(await request(verify, "POST", stale, d(stale.challenge, true))).status,
	).toBe(401);
});
test("anonymous, expired, cross-origin and rate-limited requests fail closed", async () => {
	expect((await request("term")).status).toBe(401);
	const s = await enter();
	expect(
		(await request("logout", "POST", s, {}, "https://example.org")).status,
	).toBe(403);
	expect((await request("session", "GET", s)).status).toBe(200);
	await env.DB.prepare("UPDATE accounts SET expires=0").run();
	expect((await request("term", "GET", s)).status).toBe(401);
	env.AUTH_LIMIT.limit = async () => ({ success: false });
	expect((await request("auth/register/options", "POST")).status).toBe(429);
	const page = await app.request(origin, {}, env);
	expect(page.headers.get("x-frame-options")).toBe("DENY");
});

test("document import requires a scoped session, configuration and explicit consent", async () => {
	const s = await enter();
	expect((await request("import", "POST")).status).toBe(401);
	expect((await request("import", "POST", s)).status).toBe(503);
	Object.assign(env, {
		OPENAI_API_KEY: "fixture",
		AI_MONTHLY_USD: "1",
		AI_ENABLED: "1",
	});
	expect((await request("import", "GET", s)).status).toBe(200);
	expect(
		(
			await request("import", "POST", s, {
				id: crypto.randomUUID(),
				source: { type: "text", text: "数学" },
			})
		).status,
	).toBe(400);
	expect(
		(
			await request("import", "POST", s, {
				consent: true,
				id: crypto.randomUUID(),
				source: { type: "image/png", data: "AAAAAAAA" },
			})
		).status,
	).toBe(400);
	expect((await request("import", "POST", { ...s, scope: "old" })).status).toBe(
		401,
	);
	env.AUTH_LIMIT.limit = async () => ({ success: false });
	expect((await request("import", "POST", s)).status).toBe(429);
});
test("one monthly pool across two accounts, atomic last slot and conservative failure", async () => {
	const a = await enter(),
		b = await enter(),
		db = env.DB;
	expect(monthlyCap("-1")).toBe(0);
	expect(monthlyCap("1e3")).toBe(0);
	expect(monthlyCap("1")).toBe(1000000);
	expect(model).toBe("gpt-6-luna");
	expect(reservation).toBe(318432);
	await db
		.prepare(
			"INSERT INTO ai_usage(id,month,amount,settled) VALUES('old','2020-01',1000000,1)",
		)
		.run();
	expect(await reserve(db, "x", "old", reservation, "account", "network")).toBe(
		false,
	);
	const ids = ["a", "b"];
	const allowed = await Promise.all(
		[a, b].map((s, i) =>
			reserve(db, ids[i], s.scope, reservation, "account", "network"),
		),
	);
	const boundary = await db
		.prepare(
			"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
		)
		.first<number>("closed");
	if (boundary) {
		expect(allowed).toEqual([false, false]);
		return;
	}
	expect(allowed.filter(Boolean)).toHaveLength(1);
	const id = ids[allowed.indexOf(true)];
	const amount = () =>
		db
			.prepare("SELECT amount FROM ai_usage WHERE id=?")
			.bind(id)
			.first("amount");
	expect(await reserve(db, id, b.scope, 1000000, "account", "network")).toBe(
		false,
	);
	await settle(db, id, 0, 1);
	expect(await amount()).toBe(reservation);
	await settle(db, id, 101, 2);
	await settle(db, id, 1, 1);
	expect(await amount()).toBe(14);
	expect(
		await reserve(db, "c", a.scope, reservation + 13, "account", "network"),
	).toBe(false);
	expect(
		await reserve(db, "d", b.scope, reservation + 14, "account", "network"),
	).toBe(true);
});
test("only send the selected source once; provider failure retains the reservation", async () => {
	const { scope } = await enter();
	Object.assign(env, {
		OPENAI_API_KEY: "fixture",
		AI_MONTHLY_USD: "3",
		AI_ENABLED: "1",
	});
	for (const source of [
		{ type: "text", text: "数学" },
		{
			type: "application/pdf",
			data: btoa("%PDF-1.7\n1 0 obj\nendobj\nstartxref\n10\n%%EOF"),
		},
		{ type: "image/jpeg", data: "/9j/AAAA" },
	]) {
		const input = upload.parse({
			id: crypto.randomUUID(),
			consent: true,
			source,
		});
		let calls = 0;
		const send: typeof fetch = async (_url, init) => {
			calls++;
			const body = JSON.parse(String(init?.body));
			expect(body.model).toBe("gpt-6-luna");
			expect(body.reasoning).toEqual({ effort: "none" });
			expect(body.store).toBe(false);
			expect(body.text.format.strict).toBe(true);
			expect(body.input[0].content[0].type).toBe(
				source.type === "text"
					? "input_text"
					: source.type === "image/jpeg"
						? "input_image"
						: "input_file",
			);
			return Response.json({
				model,
				status: "completed",
				usage: { input_tokens: 100, output_tokens: 10 },
				output: [
					{
						type: "message",
						content: [{ type: "output_text", text: '{"items":[]}' }],
					},
				],
			});
		};
		const tags = { caller: "a", network: "b" };
		const result = await extract(env, scope, input, tags, send);
		if (result.status === 429) {
			expect(
				await env.DB.prepare(
					"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
				).first("closed"),
			).toBe(1);
			return;
		}
		expect(result.status).toBe(200);
		expect((await extract(env, scope, input, tags, send)).status).toBe(409);
		expect(calls).toBe(1);
		const rejected = { ...input, id: crypto.randomUUID() };
		expect(
			(
				await extract(env, scope, rejected, tags, async () =>
					Response.json(
						{ error: { type: "invalid_request_error" } },
						{ status: 400 },
					),
				)
			).status,
		).toBe(502);
		expect(
			await env.DB.prepare("SELECT amount FROM ai_usage WHERE id=?")
				.bind(rejected.id)
				.first("amount"),
		).toBe(0);
		if (source.type !== "image/jpeg") continue;
		const failed = { ...input, id: crypto.randomUUID() };
		expect(
			(
				await extract(env, scope, failed, tags, async () => {
					throw Error();
				})
			).status,
		).toBe(502);
		expect(
			await env.DB.prepare("SELECT amount FROM ai_usage WHERE id=?")
				.bind(failed.id)
				.first("amount"),
		).toBe(reservation);
	}
});
test("outstanding attempts are bounded across sessions and shared addresses", async () => {
	const a = await enter(),
		b = await enter(),
		db = env.DB;
	expect(
		upload.safeParse({
			id: crypto.randomUUID(),
			consent: true,
			source: { type: "application/pdf", data: btoa("%PDF-1.7") },
		}).success,
	).toBe(false);
	const attempt = (id: string, s: Session, who: string, ip: string) =>
		reserve(db, id, s.scope, 10000000, who, ip);
	if (!(await attempt("x", a, "a", "ip"))) {
		expect(
			await db
				.prepare(
					"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
				)
				.first("closed"),
		).toBe(1);
		return;
	}
	expect(await attempt("y", a, "a", "ip")).toBe(true);
	expect(await attempt("z", a, "a", "next")).toBe(false);
	expect(await attempt("z", b, "b", "ip")).toBe(false);
	expect(await attempt("z", b, "b", "other")).toBe(true);
	await settle(db, "x", 100, 100);
	expect(
		await db
			.prepare("SELECT caller,network FROM ai_usage WHERE id='x'")
			.first(),
	).toEqual({ caller: null, network: null });
	expect(await attempt("retry", a, "a", "ip")).toBe(true);
});

test("legacy reservations still cost money but cannot lock out the caller", async () => {
	const { scope } = await enter(),
		db = env.DB;
	await db
		.prepare(
			"INSERT INTO ai_usage (id,month,amount,caller,network) VALUES ('legacy1',strftime('%Y-%m','now'),?1,'a','b'),('legacy2',strftime('%Y-%m','now'),?1,'a','b')",
		)
		.bind(reservation)
		.run();
	if (
		await db
			.prepare(
				"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
			)
			.first("closed")
	)
		return;
	const attempt = (id: string, cap = 10 * reservation) =>
		admit(db, id, scope, cap, "a", "b");
	expect(await (await attempt("short", 3 * reservation - 1))?.json()).toEqual({
		reason: "budget",
	});
	expect(await attempt("first", 3 * reservation)).toBeUndefined();
	expect((await attempt("first"))?.status).toBe(409);
	const burst = await Promise.all([attempt("second"), attempt("third")]);
	expect(burst.filter((x) => !x)).toHaveLength(1);
	expect(await burst.find(Boolean)?.json()).toMatchObject({
		reason: "cooldown",
	});
	const age = async (seconds: number) =>
		db
			.prepare(
				"UPDATE ai_usage SET started=unixepoch()-? WHERE started IS NOT NULL",
			)
			.bind(seconds)
			.run();
	await age(600);
	expect(await attempt("retry")).toBeUndefined();
	await age(601);
	expect((await attempt("early"))?.status).toBe(429);
	await age(86400);
	expect(await attempt("retry2")).toBeUndefined();
	expect(
		await db
			.prepare("SELECT sum(amount) AS total FROM ai_usage")
			.first("total"),
	).toBe(6 * reservation);
});
test("provider refusals are distinct from uncertain usage and never echo provider content", async () => {
	const { scope } = await enter();
	Object.assign(env, {
		OPENAI_API_KEY: "fixture",
		AI_MONTHLY_USD: "2",
		AI_ENABLED: "1",
	});
	const attempt = async (
		status: number,
		data: unknown,
		reason: string,
		expected: number,
	) => {
		const input = upload.parse({
			id: crypto.randomUUID(),
			consent: true,
			source: { type: "text", text: "架空" },
		});
		const res = await extract(
			env,
			scope,
			input,
			{ caller: "a", network: "b" },
			async () => Response.json(data, { status }),
		);
		if (res.status === 429) {
			expect(
				await env.DB.prepare(
					"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
				).first("closed"),
			).toBe(1);
			return;
		}
		expect(await res.json()).toEqual({ reason });
		expect(
			await env.DB.prepare("SELECT amount FROM ai_usage WHERE id=?")
				.bind(input.id)
				.first("amount"),
		).toBe(expected);
	};
	for (const [input_tokens, total] of [
		[272000, 34001],
		[272001, 68001],
	] as const) {
		await attempt(
			200,
			{
				model,
				status: "completed",
				usage: { input_tokens, output_tokens: 1 },
				output: null,
			},
			"candidates",
			total,
		);
	}
	const error = {
		type: "insufficient_quota",
		code: "insufficient_quota",
		message: "private",
	};
	await attempt(429, { error }, "quota", 0);
	await attempt(
		429,
		{ error: { ...error, code: "rate_limit_exceeded" } },
		"provider_rate",
		0,
	);
	await attempt(
		401,
		{ error: { type: "invalid_request_error" } },
		"configuration",
		0,
	);
	await attempt(
		200,
		{
			model,
			status: "completed",
			usage: { input_tokens: 100, output_tokens: 10 },
			output: null,
		},
		"candidates",
		18,
	);
	await attempt(
		429,
		{ error, usage: { input_tokens: 10 } },
		"provider_rate",
		reservation,
	);
	await attempt(500, { error }, "provider", reservation);
});
test("no metrics before notice, and a storage outage cannot trigger a second AI charge", async () => {
	const { scope } = await enter();
	let sends = 0,
		writes = 0;
	Object.assign(env, {
		OPENAI_API_KEY: "fixture",
		AI_MONTHLY_USD: "1",
		AI_ENABLED: "1",
		IMPORT_METRICS: {
			put: async () => {
				writes++;
				throw Error("fixture");
			},
		},
	});
	const raw = {
		items: [
			{
				kind: "subject",
				name: "例",
				credits: null,
				required: 0,
				scheduled: null,
				limit: null,
			},
		],
	};
	for (const analyticsNotice of [undefined, true] as const) {
		const input = upload.parse({
			id: crypto.randomUUID(),
			consent: true,
			analyticsNotice,
			source: { type: "text", text: "例" },
		});
		const res = await extract(
			env,
			scope,
			input,
			{ caller: "a", network: "b" },
			async () => {
				sends++;
				return Response.json({
					model,
					status: "completed",
					usage: { input_tokens: 100, output_tokens: 10 },
					output: [
						{
							type: "message",
							content: [{ type: "output_text", text: JSON.stringify(raw) }],
						},
					],
				});
			},
		);
		if (res.status === 429) {
			expect(
				await env.DB.prepare(
					"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
				).first("closed"),
			).toBe(1);
			return;
		}
		expect(res.status).toBe(200);
		expect(writes).toBe(analyticsNotice ? 1 : 0);
		expect(
			await env.DB.prepare("SELECT amount FROM ai_usage WHERE id=?")
				.bind(input.id)
				.first("amount"),
		).toBe(18);
	}
	expect(sends).toBe(2);
});
