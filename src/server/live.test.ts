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
import { snapshot, termId } from "../domain/term";
import { type Bindings, live } from "./live";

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
	const schema = readFileSync(
		new URL("../../migrations/0001_school.sql", import.meta.url),
		"utf8",
	);
	await DB.batch(
		schema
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
