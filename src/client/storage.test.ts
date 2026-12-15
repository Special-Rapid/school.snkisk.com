import { afterEach, expect, test, vi } from "vitest";
import { emptyTerm, type Snapshot, termId } from "../domain/term";
import { prepare, readTerm, reconcile, save } from "./storage";

const base: Snapshot = {
	id: termId,
	version: 2,
	requestId: crypto.randomUUID(),
	data: emptyTerm(),
};
const pending = prepare(base, {
	kind: "addSubject",
	value: {
		id: crypto.randomUUID(),
		name: "Example",
		requiredUnits: 10,
		scheduledUnits: 7,
		exemptionLimit: null,
	},
});
const stored = pending.expected;
afterEach(() => vi.unstubAllGlobals());

test.each([
	[stored, "saved"],
	[{ ...stored, requestId: crypto.randomUUID() }, "conflict"],
	[{ ...stored, version: 4 }, "conflict"],
	[{ ...stored, data: emptyTerm() }, "conflict"],
	[base, "failed"],
	[null, "unknown"],
] as const)(
	"reconciles a lost reply against %j without replay",
	async (value, state) => {
		const request = vi
			.fn()
			.mockRejectedValueOnce(Error("lost"))
			.mockResolvedValueOnce(Response.json(value));
		vi.stubGlobal("fetch", request);
		expect((await save(pending)).state).toBe(state);
		expect(request.mock.calls.map(([, init]) => init.method ?? "GET")).toEqual([
			"PUT",
			"GET",
		]);
	},
);

test("a lost response reconciles only against the same term", async () => {
	const id = "2027-spring";
	const planned = prepare(
		{ ...base, id },
		{ kind: "setCourse", value: "Evening" },
	);
	const request = vi
		.fn()
		.mockRejectedValueOnce(Error("lost"))
		.mockResolvedValueOnce(Response.json({ ...planned.expected, id: termId }));
	vi.stubGlobal("fetch", request);
	expect(await save(planned)).toEqual({ state: "unknown", pending: planned });
	expect(
		request.mock.calls.map(([, init]) => init.headers["X-School-Term"]),
	).toEqual([id, id]);
});
test("an early read cannot rule out a delayed commit", async () => {
	const request = vi
		.fn()
		.mockRejectedValueOnce(Error("timeout"))
		.mockResolvedValueOnce(Response.json(base))
		.mockResolvedValueOnce(Response.json(stored));
	vi.stubGlobal("fetch", request);
	expect(await save(pending)).toMatchObject({
		state: "failed",
		message: expect.stringContaining("保存を確認できませんでした"),
	});
	expect(await reconcile(pending)).toEqual({ state: "saved", value: stored });
	expect(request.mock.calls.map(([, init]) => init.method ?? "GET")).toEqual([
		"PUT",
		"GET",
		"GET",
	]);
});

test("an unresolved save can be checked later without another write", async () => {
	const request = vi
		.fn()
		.mockRejectedValueOnce(Error("lost"))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValueOnce(Response.json(stored));
	vi.stubGlobal("fetch", request);
	expect(await save(pending)).toEqual({ state: "unknown", pending });
	expect(await reconcile(pending)).toEqual({ state: "saved", value: stored });
	expect(request.mock.calls.map(([, init]) => init.method ?? "GET")).toEqual([
		"PUT",
		"GET",
		"GET",
	]);
});

test("reports the saved version after a conflict and keeps the draft unchanged", async () => {
	const other = {
		...stored,
		requestId: crypto.randomUUID(),
		data: emptyTerm(),
	};
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 409 }))
			.mockResolvedValueOnce(Response.json(other)),
	);
	expect(await save(pending)).toEqual({ state: "conflict", value: other });
	expect(pending.request.version).toBe(2);
	expect(pending.expected.data.subjects).toHaveLength(1);
});

test("will not treat a missing or invalid term as an empty one", async () => {
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 404 }))
			.mockResolvedValueOnce(Response.json({ ...stored, data: { format: 9 } })),
	);
	await expect(readTerm()).rejects.toThrow();
	await expect(readTerm()).rejects.toThrow();
});
