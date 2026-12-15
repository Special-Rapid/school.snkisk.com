import { expect, test } from "vitest";
import { consultation, plan } from "./calculation/plan";
import { buildProgress } from "./calculation/progress";
import { due } from "./reminders";
import { changeTerm, emptyTerm, type Term, termData } from "./term";

const id = crypto.randomUUID();
const subject = {
	id,
	name: "数学",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: 4,
};
const past = {
	id: crypto.randomUUID(),
	subjectId: id,
	course: "other",
	status: "confirmed",
	date: "2026-12-14",
	start: "22:45",
	end: "23:50",
	location: "",
	units: 2,
} as const;
const upcoming = {
	...past,
	id: crypto.randomUUID(),
	date: "2026-12-16",
	units: 4,
};
const data: Term = {
	...emptyTerm(),
	subjects: [subject],
	lessons: [past, upcoming],
	records: [{ lessonId: past.id, value: { status: "present" } }],
	work: [
		{ subjectId: id, counts: { completed: 2, submitted: 1, recognized: 1 } },
	],
};
const row = buildProgress(data, "2026-12-15T12:00").rows[0];
const inputs = { missed: 1, extra: 1, target: 1 };
test("reverse planning includes confirmed other-course lessons only once and never changes records", () => {
	const before = structuredClone(data);
	expect(plan(row, inputs).result).toEqual({
		additional: 3,
		credit: 4,
		minimum: 0,
		expected: 6,
		remaining: 0,
		currentRemaining: 3,
	});
	expect(plan(row, { ...inputs, submissions: 2 }).result).toMatchObject({
		currentRemaining: 1,
		additional: 3,
	});
	expect(
		plan(row, { ...inputs, missed: 4, extra: 0, target: 4 }).result,
	).toMatchObject({ minimum: 4, additional: 4, remaining: 3 });
	expect(plan(row, { ...inputs, extra: 12 }).result).toMatchObject({
		additional: 0,
		credit: 0,
	});
	expect(data).toEqual(before);
	expect(consultation("数学", 3)).toContain("あと3単位時間");
});
test("a zero limit differs from an unknown limit", () => {
	const withLimit = (exemptionLimit: number | null) => ({
		...row,
		subject: { ...subject, exemptionLimit },
	});
	expect(plan(withLimit(null), inputs).result?.minimum).toBeNull();
	expect(plan(withLimit(0), inputs).result).toBeUndefined();
	expect(plan(withLimit(0), { ...inputs, target: 0 }).result?.additional).toBe(
		4,
	);
});
test.each([
	{ target: 5 },
	{ missed: 5 },
	{ extra: NaN },
	{ extra: -1 },
	{ extra: Number.MAX_SAFE_INTEGER },
	{ target: 1.5 },
	{ submissions: -1 },
])("invalid inputs suppress a stale forecast %o", (bad) => {
	expect(plan(row, { ...inputs, ...bad }).result).toBeUndefined();
});
test("reminders follow the end minute across midnight, excluding attendance pending credit", () => {
	const pending: Term = { ...data, records: [] };
	expect(due(pending, "2026-12-14T23:49")).toEqual([]);
	expect(due(pending, "2026-12-14T23:50")).toEqual([past]);
	const delayed = changeTerm(pending, { kind: "setReminder", value: 15 });
	expect(due(delayed, "2026-12-15T00:04")).toEqual([]);
	expect(due(delayed, "2026-12-15T00:05")).toEqual([past]);
	expect(due({ ...delayed, reminderMinutes: -1 }, "2026-12-15T00:05")).toEqual(
		[],
	);
	expect(
		due(
			{ ...pending, lessons: [{ ...past, status: "cancelled" }] },
			"2026-12-15T00:05",
		),
	).toEqual([]);
	expect(
		due(
			{
				...pending,
				records: [
					{
						lessonId: past.id,
						value: { status: "partial", creditedUnits: null },
					},
				],
			},
			"2026-12-15T00:05",
		),
	).toEqual([]);
	expect(termData.safeParse({ ...pending, reminderMinutes: 5 }).success).toBe(
		false,
	);
});
