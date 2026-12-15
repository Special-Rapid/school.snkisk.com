import type { D1Database } from "@cloudflare/workers-types";
import type {
	AuthenticationResponseJSON,
	RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { upload } from "../domain/document";
import { emptyTerm, termId } from "../domain/term";
import { termApi } from "./api";
import { available, extract } from "./extract";
import type { Diagnostics } from "./records";

type Account = { owner: string; scope: string; expires: number };
export type Bindings = {
	DB: D1Database;
	OPENAI_API_KEY?: string;
	AI_ENABLED?: string;
	IMPORT_METRICS?: Diagnostics;
	AI_MONTHLY_USD?: string;
	ASSETS: { fetch: (r: Request) => Promise<Response> };
	AUTH_LIMIT: {
		limit: (opts: { key: string }) => Promise<{ success: boolean }>;
	};
};
const cookie = {
	path: "/",
	secure: true,
	httpOnly: true,
	sameSite: "Strict",
} as const;
const sessionName = "__Host-school";
const nonceName = "__Host-ceremony";
const lifetime = 60 * 60 * 24 * 7;
const random = () => crypto.randomUUID() + crypto.randomUUID();
async function hash(s: string) {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(s),
	);
	return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export function live(origin: string) {
	const rpID = new URL(origin).hostname;
	const app = new Hono<{
		Bindings: Bindings;
		Variables: { account: Account };
	}>();
	app.onError((_, c) => c.body(null, 500));
	app.use("*", async (c, next) => {
		if (new URL(c.req.url).origin !== origin) return c.body(null, 403);
		await next();
		c.header("X-Content-Type-Options", "nosniff");
		c.header("Referrer-Policy", "no-referrer");
		c.header("X-Frame-Options", "DENY");
		c.header(
			"Content-Security-Policy",
			"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
		);
		c.header(
			"Permissions-Policy",
			"camera=(), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)",
		);
		c.header("Cache-Control", "no-store");
	});
	app.use("/api/*", async (c, next) => {
		if (
			c.req.header("X-School-Local") !== "1" ||
			(c.req.header("Sec-Fetch-Site") ?? "same-origin") !== "same-origin" ||
			(c.req.header("Origin") ?? origin) !== origin ||
			(c.req.method !== "GET" &&
				(c.req.header("Origin") !== origin ||
					c.req.header("Content-Type")?.split(";")[0] !== "application/json"))
		)
			return c.body(null, 403);
		await next();
	});
	app.use("/api/auth/*", bodyLimit({ maxSize: 32768 }), async (c, next) => {
		if (
			!(
				await c.env.AUTH_LIMIT.limit({
					key: c.req.header("CF-Connecting-IP") ?? "unknown",
				})
			).success
		)
			return c.body(null, 429);
		await next();
	});
	app.post("/api/auth/:purpose/options", async (c) => {
		const purpose = c.req.param("purpose");
		if (purpose !== "register" && purpose !== "login") return c.body(null, 404);
		const owner = crypto.randomUUID();
		const options =
			purpose === "register"
				? await generateRegistrationOptions({
						rpName: "Schooling Manager",
						rpID,
						userID: new TextEncoder().encode(owner),
						userName: `Schooling ${owner.slice(0, 8)}`,
						userDisplayName: `Schooling ${owner.slice(0, 8)}`,
						authenticatorSelection: {
							residentKey: "required",
							requireResidentKey: true,
							userVerification: "required",
						},
						attestationType: "none",
						supportedAlgorithmIDs: [-7, -257],
					})
				: await generateAuthenticationOptions({
						rpID,
						userVerification: "required",
					});
		const token = random();
		const db = c.env.DB;
		await db.batch([
			db.prepare("DELETE FROM challenges WHERE expires <= unixepoch()"),
			db
				.prepare(
					"INSERT INTO challenges(token_hash,purpose,challenge,owner,expires) VALUES(?,?,?,?,unixepoch()+300)",
				)
				.bind(await hash(token), purpose, options.challenge, owner),
		]);
		setCookie(c, nonceName, token, { ...cookie, maxAge: 300 });
		return c.json(options);
	});
	app.post("/api/auth/:purpose/verify", async (c) => {
		const db = c.env.DB;
		const token = getCookie(c, nonceName);
		if (!token) return c.body(null, 401);
		const purpose = c.req.param("purpose");
		const pending = await db
			.prepare(
				"DELETE FROM challenges WHERE token_hash=? AND purpose=? AND expires>unixepoch() RETURNING challenge,owner",
			)
			.bind(await hash(token), purpose)
			.first<{ challenge: string; owner: string }>();
		if (!pending) return c.body(null, 401);
		const response = await c.req
			.json<RegistrationResponseJSON | AuthenticationResponseJSON>()
			.catch(() => null);
		if (
			typeof response?.id !== "string" ||
			!response.id ||
			response.id.length > 1500 ||
			response.rawId !== response.id
		)
			return c.body(null, 400);
		const verify = {
			expectedChallenge: pending.challenge,
			expectedOrigin: origin,
			expectedRPID: rpID,
			requireUserVerification: true,
		};
		const sid = random(),
			scope = crypto.randomUUID(),
			digest = await hash(sid);
		if (purpose === "register") {
			const result = await verifyRegistrationResponse({
				response: response as RegistrationResponseJSON,
				...verify,
				supportedAlgorithmIDs: [-7, -257],
			}).catch(() => null);
			if (!result?.verified || !result.registrationInfo)
				return c.body(null, 401);
			const credential = result.registrationInfo.credential;
			if (credential.id !== response.id) return c.body(null, 401);
			await db.batch([
				db
					.prepare(
						"INSERT INTO accounts(owner,credential,public_key,counter,session_hash,scope,expires) VALUES(?,?,?,?,?,?,unixepoch()+?)",
					)
					.bind(
						pending.owner,
						credential.id,
						credential.publicKey.buffer.slice(
							credential.publicKey.byteOffset,
							credential.publicKey.byteOffset + credential.publicKey.byteLength,
						),
						credential.counter,
						digest,
						scope,
						lifetime,
					),
				db
					.prepare(
						"INSERT INTO terms(id,version,requestId,data) VALUES(?,0,NULL,?)",
					)
					.bind(`${pending.owner}:${termId}`, JSON.stringify(emptyTerm())),
			]);
		} else if (purpose === "login") {
			const user = await db
				.prepare(
					"SELECT owner,public_key,counter FROM accounts WHERE credential=?",
				)
				.bind(response.id)
				.first<{ owner: string; public_key: number[]; counter: number }>();
			if (!user) return c.body(null, 401);
			const result = await verifyAuthenticationResponse({
				response: response as AuthenticationResponseJSON,
				...verify,
				credential: {
					id: response.id,
					publicKey: new Uint8Array(user.public_key),
					counter: user.counter,
				},
			}).catch(() => null);
			if (!result?.verified) return c.body(null, 401);
			const updated = await db
				.prepare(
					"UPDATE accounts SET counter=?,session_hash=?,scope=?,expires=unixepoch()+? WHERE owner=? AND counter=? RETURNING owner",
				)
				.bind(
					result.authenticationInfo.newCounter,
					digest,
					scope,
					lifetime,
					user.owner,
					user.counter,
				)
				.first();
			if (!updated) return c.body(null, 409);
		} else return c.body(null, 404);
		setCookie(c, sessionName, sid, { ...cookie, maxAge: lifetime });
		return c.json({ scope });
	});
	app.use("/api/*", async (c, next) => {
		const sid = getCookie(c, sessionName);
		if (!sid) return c.body(null, 401);
		const account = await c.env.DB.prepare(
			"SELECT owner,scope,expires FROM accounts WHERE session_hash=? AND expires>unixepoch()",
		)
			.bind(await hash(sid))
			.first<Account>();
		if (
			!account ||
			(c.req.path !== "/api/session" &&
				c.req.header("X-School-Scope") !== account.scope)
		)
			return c.body(null, 401);
		c.set("account", account);
		await next();
	});
	app.get("/api/import", (c) => c.json({ available: available(c.env) }));
	app.post(
		"/api/import",
		bodyLimit({ maxSize: 4 * 1024 * 1024 + 1024 }),
		async (c) => {
			if (!available(c.env)) return c.body(null, 503);
			const { scope, owner } = c.get("account");
			if (!(await c.env.AUTH_LIMIT.limit({ key: `import:${owner}` })).success)
				return c.json({ reason: "rate" }, 429);
			const parsed = upload.safeParse(await c.req.json().catch(() => null));
			if (!parsed.success) return c.body(null, 400);
			const address = c.req.header("CF-Connecting-IP") ?? "unknown";
			const key = await crypto.subtle.importKey(
				"raw",
				new TextEncoder().encode(c.env.OPENAI_API_KEY),
				{ name: "HMAC", hash: "SHA-256" },
				false,
				["sign"],
			);
			const tag = async (value: string) =>
				btoa(
					String.fromCharCode(
						...new Uint8Array(
							await crypto.subtle.sign(
								"HMAC",
								key,
								new TextEncoder().encode(
									`${new Date().toISOString().slice(0, 7)}:${value}`,
								),
							),
						),
					),
				);
			return extract(c.env, scope, parsed.data, {
				caller: await tag(`owner:${owner}`),
				network: await tag(`ip:${address}`),
			});
		},
	);
	app.get("/api/session", (c) => {
		const { scope, expires } = c.get("account");
		return c.json({ scope, expires });
	});
	app.post("/api/logout", async (c) => {
		const { owner, scope } = c.get("account");
		await c.env.DB.prepare(
			"UPDATE accounts SET session_hash=NULL,scope=NULL,expires=0 WHERE owner=? AND scope=?",
		)
			.bind(owner, scope)
			.run();
		setCookie(c, sessionName, "", { ...cookie, maxAge: 0 });
		return c.body(null, 204);
	});
	app.delete("/api/account", async (c) => {
		const { owner, scope } = c.get("account"),
			db = c.env.DB;
		const out = await db.batch([
			db
				.prepare(
					"DELETE FROM terms WHERE id GLOB ? AND EXISTS (SELECT 1 FROM accounts WHERE owner=? AND scope=?)",
				)
				.bind(`${owner}:*`, owner, scope),
			db
				.prepare("DELETE FROM accounts WHERE owner=? AND scope=?")
				.bind(owner, scope),
		]);
		if (out[1].meta.changes !== 1) return c.body(null, 401);
		setCookie(c, sessionName, "", { ...cookie, maxAge: 0 });
		return c.body(null, 204);
	});
	app.all("/api/term", async (c) =>
		(await termApi(c.env.DB, c.get("account"))).fetch(c.req.raw),
	);
	app.all("/api/*", (c) => c.body(null, 404));
	app.get("*", async (c) => {
		const asset = await c.env.ASSETS.fetch(c.req.raw);
		return new Response(asset.body, asset);
	});
	return app;
}
