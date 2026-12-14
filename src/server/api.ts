import type { D1Database } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { subject } from "../domain/subject.ts";

const subjects = sqliteTable("subjects", {
	id: integer().primaryKey(),
	name: text().notNull(),
	requiredUnits: integer().notNull(),
	scheduledUnits: integer().notNull(),
	version: integer().notNull(),
});
export async function localApi(binding: D1Database) {
	await binding
		.prepare(
			"CREATE TABLE IF NOT EXISTS subjects (id INTEGER PRIMARY KEY CHECK(id = 1), name TEXT NOT NULL, requiredUnits INTEGER NOT NULL, scheduledUnits INTEGER NOT NULL, version INTEGER NOT NULL)",
		)
		.run();
	const db = drizzle(binding);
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
	app.get("/api/subject", async (c) => {
		const [row] = await db.select().from(subjects).limit(1);
		if (!row) return c.json(null);
		const { id: _, ...record } = row;
		return c.json(record);
	});
	app.put("/api/subject", async (c) => {
		const input = subject.safeParse(await c.req.json().catch(() => null));
		if (!input.success || input.data.version === Number.MAX_SAFE_INTEGER)
			return c.body(null, 400);
		const { version } = input.data;
		const record = { ...input.data, version: version + 1 };
		const changed =
			version === 0
				? await db
						.insert(subjects)
						.values({ id: 1, ...record })
						.onConflictDoNothing()
						.returning({ id: subjects.id })
				: await db
						.update(subjects)
						.set(record)
						.where(and(eq(subjects.id, 1), eq(subjects.version, version)))
						.returning({ id: subjects.id });
		return changed.length ? c.json(record) : c.body(null, 409);
	});
	return app;
}
