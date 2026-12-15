import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { subject } from "../domain/subject.ts";
import {
	academicTerm,
	emptyTerm,
	InvalidChange,
	mutation,
	revise,
	snapshot,
	type Term,
	termId,
} from "../domain/term.ts";

const terms = sqliteTable("terms", {
	id: text().primaryKey(),
	version: integer().notNull(),
	requestId: text(),
	data: text({ mode: "json" }).$type<Term>().notNull(),
});

async function seedData(binding: D1Database) {
	const data = emptyTerm();
	const exists = await binding
		.prepare(
			"SELECT 1 FROM sqlite_master WHERE type='table' AND name='subjects'",
		)
		.first();
	if (exists) {
		const row = await binding
			.prepare(
				"SELECT name, requiredUnits, scheduledUnits FROM subjects WHERE id = 1",
			)
			.first();
		if (row)
			data.subjects.push(
				subject.parse({
					...row,
					id: crypto.randomUUID(),
					exemptionLimit: null,
				}),
			);
	}
	return data;
}

export async function localApi(binding: D1Database) {
	await binding
		.prepare(
			"CREATE TABLE IF NOT EXISTS terms (id TEXT PRIMARY KEY, version INTEGER NOT NULL, requestId TEXT, data TEXT NOT NULL)",
		)
		.run();
	return termApi(binding);
}

export async function termApi(
	binding: D1Database,
	account?: { owner: string; scope: string },
) {
	const key = account ? `${account.owner}:${termId}` : termId;
	const db = drizzle(binding);
	const current = () => db.select().from(terms).where(eq(terms.id, key)).get();
	if (!account && !(await current())) {
		await db
			.insert(terms)
			.values({
				id: key,
				version: 0,
				requestId: null,
				data: await seedData(binding),
			})
			.onConflictDoNothing();
	}
	const storedKey = (id: string) => (account ? `${account.owner}:${id}` : id);
	const read = async (id: string) => {
		const row = await db
			.select()
			.from(terms)
			.where(eq(terms.id, storedKey(id)))
			.get();
		if (!row && id === termId) throw Error("Missing original term");
		return snapshot.parse(
			row
				? { ...row, id }
				: { id, version: 0, requestId: null, data: emptyTerm() },
		);
	};
	const app = new Hono();
	app.use("*", async (c, next) => {
		c.header("Cache-Control", "no-store");
		if (
			c.req.header("x-school-local") !== "1" ||
			(c.req.header("sec-fetch-site") ?? "same-origin") !== "same-origin"
		)
			return c.body(null, 403);
		await next();
	});
	app.all("/api/subject", (c) => c.body(null, 410));
	app.get("/api/term", async (c) => {
		const id = academicTerm.safeParse(c.req.header("X-School-Term") ?? termId);
		return id.success ? c.json(await read(id.data)) : c.body(null, 400);
	});
	app.put("/api/term", bodyLimit({ maxSize: 65536 }), async (c) => {
		const raw = await c.req.arrayBuffer();
		const parsed = mutation.safeParse(
			await new Response(raw).json().catch(() => null),
		);
		if (raw.byteLength > 8192 && parsed.data?.change.kind !== "import")
			return c.body(null, 413);
		if (!parsed.success || parsed.data.version === Number.MAX_SAFE_INTEGER)
			return c.body(null, 400);
		const { id, version, change, requestId } = parsed.data;
		if (id !== c.req.header("X-School-Term")) return c.body(null, 400);
		const previous = await read(id);
		if (previous.version !== version || previous.requestId === requestId)
			return c.body(null, 409);
		let data: Term;
		try {
			data = revise(previous, change);
		} catch (error) {
			if (error instanceof InvalidChange)
				return c.json({ error: error.message }, 422);
			throw error;
		}
		const authorized = account
			? sql`EXISTS (SELECT 1 FROM accounts WHERE owner = ${account.owner} AND scope = ${account.scope} AND expires > unixepoch())`
			: sql`1`;
		if (version === 0 && id !== termId) {
			const created =
				await db.get(sql`INSERT INTO terms(id,version,requestId,data)
 SELECT ${storedKey(id)},1,${requestId},${JSON.stringify(data)} WHERE ${authorized}
 ON CONFLICT(id) DO NOTHING RETURNING id`);
			return created
				? c.json(snapshot.parse({ id, version: 1, requestId, data }))
				: c.body(null, 409);
		}
		const [written] = await db
			.update(terms)
			.set({ data, requestId, version: version + 1 })
			.where(
				and(
					eq(terms.id, storedKey(id)),
					eq(terms.version, version),
					authorized,
				),
			)
			.returning();
		return written
			? c.json(snapshot.parse({ ...written, id }))
			: c.body(null, 409);
	});
	return app;
}
