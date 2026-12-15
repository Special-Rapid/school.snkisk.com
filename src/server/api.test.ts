import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Change, emptyTerm, snapshot, termId } from "../domain/term";
import { localApi } from "./api";

const headers = {
	"X-School-Term": termId,
	"X-School-Local": "1",
	"Content-Type": "application/json",
};
const example = {
	id: crypto.randomUUID(),
	name: "Example",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: null,
};
const add: Change = { kind: "addSubject", value: example };
function payload(version: number, change: Change = add) {
	return { id: termId, version, requestId: crypto.randomUUID(), change };
}
let env: Miniflare;
let api: Awaited<ReturnType<typeof localApi>>;
beforeEach(() => {
	env = new Miniflare({
		modules: true,
		script: "export default {}",
		d1Databases: ["DB"],
	});
});
afterEach(async () => {
	await env.dispose();
});
async function start() {
	api = await localApi(await env.getD1Database("DB"));
}
function write(body: unknown) {
	return api.request("/api/term", {
		method: "PUT",
		headers,
		body: JSON.stringify(body),
	});
}
async function read() {
	const res = await api.request("/api/term", { headers });
	expect(res.status).toBe(200);
	expect(res.headers.get("cache-control")).toBe("no-store");
	return snapshot.parse(await res.json());
}

test("the legacy record is imported just once, including after deleting the last subject", async () => {
	const db = await env.getD1Database("DB");
	await db
		.prepare(
			"CREATE TABLE subjects(id INTEGER PRIMARY KEY,name TEXT,requiredUnits INTEGER,scheduledUnits INTEGER,version INTEGER)",
		)
		.run();
	await db.prepare("INSERT INTO subjects VALUES(1,'Example',10,7,5)").run();
	await Promise.all([start(), start()]);
	const first = await read();
	const imported = first.data.subjects[0];
	expect(first.data.subjects).toEqual([{ ...example, id: expect.any(String) }]);
	await start();
	expect(await read()).toEqual(first);
	expect(
		(await write(payload(0, { kind: "removeSubject", id: imported.id })))
			.status,
	).toBe(200);
	await start();
	expect((await read()).data).toEqual({
		...emptyTerm(),
		recent: [{ version: 1, kind: "removeSubject" }],
	});
	expect(await db.prepare("SELECT * FROM subjects").first()).toMatchObject({
		name: "Example",
		version: 5,
	});
}, 20000);

test("a malformed legacy subject cannot silently become an empty term", async () => {
	const db = await env.getD1Database("DB");
	await db
		.prepare(
			"CREATE TABLE subjects AS SELECT 1 AS id,'' AS name,10 AS requiredUnits,7 AS scheduledUnits",
		)
		.run();
	await expect(start()).rejects.toThrow();
	expect(await db.prepare("SELECT * FROM terms").first()).toBeNull();
});

test("only same-origin clients using the new protocol can write valid data", async () => {
	await start();
	const original = await read();
	const legacy = { "X-School-Local": "1", "Content-Type": "application/json" };
	expect(
		(
			await api.request("/api/term", {
				method: "PUT",
				headers: legacy,
				body: JSON.stringify(payload(0)),
			})
		).status,
	).toBe(400);
	expect(
		await (await api.request("/api/term", { headers: legacy })).json(),
	).toEqual(original);
	expect(original).toEqual({
		id: termId,
		version: 0,
		requestId: null,
		data: emptyTerm(),
	});
	expect(
		(await api.request("/api/subject", { headers, method: "PUT" })).status,
	).toBe(410);
	expect((await api.request("/api/term")).status).toBe(403);
	expect(
		(
			await api.request("/api/term", {
				headers: { ...headers, "Sec-Fetch-Site": "cross-site" },
				method: "PUT",
			})
		).status,
	).toBe(403);
	const input = payload(0);
	for (const invalid of [
		{ name: "   " },
		{ requiredUnits: "" },
		{ requiredUnits: -1 },
		{ scheduledUnits: 1.5 },
		{ scheduledUnits: 2 ** 53 },
		{ exemptionLimit: 11 },
		{ id: "not-a-uuid" },
		{ actualUnits: 2 },
	])
		expect(
			(
				await write({
					...input,
					change: { kind: "addSubject", value: { ...example, ...invalid } },
				})
			).status,
		).toBe(400);
	for (const invalid of [
		{ id: "different" },
		{ version: null },
		{ requestId: null },
		{ change: { kind: "unknown" } },
	])
		expect((await write({ ...input, ...invalid })).status).toBe(400);
	expect((await write({ ...input, extra: "x".repeat(8192) })).status).toBe(413);
	expect(await read()).toEqual(original);
});

test("D1 commits one concurrent writer, rejects replays and never drops unrelated records", async () => {
	await start();
	const input = payload(0);
	const creates = await Promise.all([write(input), write(input)]);
	expect(creates.map((r) => r.status).sort()).toEqual([200, 409]);
	expect((await write({ ...input, version: 1 })).status).toBe(409);
	expect((await write(payload(1))).status).toBe(422);
	const other = {
		...example,
		id: crypto.randomUUID(),
		name: " Other ",
		exemptionLimit: 0,
	};
	expect(
		(await write(payload(1, { kind: "addSubject", value: other }))).status,
	).toBe(200);
	const edits = await Promise.all(
		[8, 0].map((scheduledUnits) =>
			write(
				payload(2, {
					kind: "editSubject",
					value: { ...example, scheduledUnits },
				}),
			),
		),
	);
	expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
	const stored = await edits.find((r) => r.ok)?.json();
	expect(await read()).toEqual(stored);
	expect(stored).toMatchObject({
		version: 3,
		data: { subjects: [{ id: example.id }, { ...other, name: "Other" }] },
	});
	expect((await write(input)).status).toBe(409);
	expect(await read()).toEqual(stored);
}, 20000);
test("a stale subject delete cannot race a lesson into an orphaned state", async () => {
	await start();
	await write(payload(0));
	const item = {
		id: crypto.randomUUID(),
		subjectId: example.id,
		date: "2026-12-10",
		start: "08:00",
		end: "09:00",
		location: "Room 1",
		course: "own",
		status: "confirmed",
		units: 2,
	} as const;
	const schedule = payload(1, { kind: "addLesson", value: item });
	expect((await write(schedule)).status).toBe(200);
	const remove = payload(1, { kind: "removeSubject", id: example.id });
	expect((await write(remove)).status).toBe(409);
	expect((await write({ ...remove, version: 2 })).status).toBe(422);
	expect(
		(
			await write(
				payload(2, { kind: "editLesson", value: { ...item, units: 8 } }),
			)
		).status,
	).toBe(422);
	await start();
	expect(await read()).toMatchObject({
		version: 2,
		data: { subjects: [example], lessons: [item] },
	});
});

test("D1 rejects future attendance, preserves the winning mark and requires an explicit reset", async () => {
	await start();
	await write(payload(0));
	const item = {
		id: crypto.randomUUID(),
		subjectId: example.id,
		date: "9999-10-12",
		start: "08:00",
		end: "09:00",
		location: "Room 1",
		course: "own",
		status: "confirmed",
		units: 2,
	} as const;
	const mark = {
		kind: "setAttendance",
		id: item.id,
		value: { status: "partial", creditedUnits: null },
	} as const;
	expect(
		(await write(payload(1, { kind: "addLesson", value: item }))).status,
	).toBe(200);
	expect((await write(payload(2, mark))).status).toBe(422);
	const past = { ...item, date: "2001-12-01" };
	expect(
		(await write(payload(2, { kind: "editLesson", value: past }))).status,
	).toBe(200);
	expect(
		(
			await write(
				payload(3, { ...mark, value: { status: "partial", creditedUnits: 3 } }),
			)
		).status,
	).toBe(422);
	const actions = await Promise.all(
		[mark, { ...mark, value: { status: "present" } } as const].map((value) =>
			write(payload(3, value)),
		),
	);
	expect(actions.map((r) => r.status).sort()).toEqual([200, 409]);
	const committed = await actions.find((r) => r.ok)?.json();
	const remove = { kind: "removeLesson", id: item.id } as const;
	expect((await write(payload(4, remove))).status).toBe(422);
	expect(
		(await write(payload(4, { kind: "editLesson", value: item }))).status,
	).toBe(422);
	await start();
	expect(await read()).toEqual(committed);
	expect((await read()).data.records).toHaveLength(1);
	expect((await write(payload(4, { ...mark, value: null }))).status).toBe(200);
	expect((await write(payload(5, remove))).status).toBe(200);
	const { recent, ...remaining } = (await read()).data;
	expect(recent).toHaveLength(6);
	expect(remaining).toEqual({ ...emptyTerm(), subjects: [example] });
}, 20000);

test("changing reminders shares the term revision and persists across reloads", async () => {
	await start();
	expect(
		(await write(payload(0, { kind: "setReminder", value: 60 }))).status,
	).toBe(200);
	expect(
		(await write(payload(0, { kind: "setReminder", value: -1 }))).status,
	).toBe(409);
	await start();
	expect((await read()).data.reminderMinutes).toBe(60);
	expect((await write(payload(1))).status).toBe(200);
	expect((await read()).data.reminderMinutes).toBe(60);
});

test("an unvisited term starts empty and keeps only its 30 most recent operations", async () => {
	await start();
	const id = "2025-spring";
	const h = { ...headers, "X-School-Term": id };
	const original = await read();
	for (let v = 0; v < 31; v++) {
		const res = await api.request("/api/term", {
			method: "PUT",
			headers: h,
			body: JSON.stringify({
				...payload(v, { kind: "setCourse", value: `Course ${v}` }),
				id,
			}),
		});
		expect(res.status).toBe(200);
	}
	const value = snapshot.parse(
		await (await api.request("/api/term", { headers: h })).json(),
	);
	expect(value.data.courseName).toEqual("Course 30");
	expect(value.data.recent?.map((x) => x.version)).toEqual(
		Array.from({ length: 30 }, (_, i) => 31 - i),
	);
	expect(await read()).toEqual(original);
}, 15000);
