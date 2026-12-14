import { expect, test } from "vitest";
import type { Attendance } from "../attendance";
import type { Lesson } from "../lesson";
import type { Subject } from "../subject";
import { emptyTerm, type Term, termData } from "../term";
import { buildProgress } from "./progress";

const now = "2026-12-14T10:00";
const sample = {
	id: crypto.randomUUID(),
	name: "Math",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: 4,
};
function fixture(...subjects: Subject[]) {
	const data: Term = { ...emptyTerm(), subjects };
	let ordinal = 0;
	function add(
		subject: Subject,
		units: number,
		mark?: Attendance,
		attrs?: Partial<Lesson>,
	) {
		const item: Lesson = {
			id: crypto.randomUUID(),
			subjectId: subject.id,
			units,
			date: `2026-11-${String(++ordinal).padStart(2, "0")}`,
			start: "09:00",
			end: "10:40",
			course: "own",
			status: "confirmed",
			location: "",
			...attrs,
		};
		data.lessons.push(item);
		if (mark) data.records.push({ lessonId: item.id, value: mark });
		return item;
	}
	return { add, read: (at = now) => buildProgress(termData.parse(data), at) };
}
test("empty and zero-requirement terms are valid", () => {
	expect(buildProgress(emptyTerm(), now)).toMatchObject({
		required: 0,
		progress: 0,
		rows: [],
		gap: 0,
		assignments: 0,
	});
	const { add, read } = fixture({
		...sample,
		requiredUnits: 0,
		exemptionLimit: 0,
	});
	add(sample, 2, { status: "present" });
	expect(read()).toMatchObject({
		required: 0,
		progress: 0,
		attended: 2,
		gap: 0,
		assignments: 0,
	});
});
test("provisional assignments include only known own misses and earned other attendance", () => {
	const { add, read } = fixture(sample);
	add(sample, 2, { status: "present" });
	add(sample, 2, { status: "partial", creditedUnits: 1 });
	add(sample, 1, { status: "absent" });
	add(sample, 1, { status: "partial", creditedUnits: null });
	add(sample, 1);
	add(sample, 2, { status: "partial", creditedUnits: 1 }, { course: "other" });
	add(sample, 2, { status: "absent" }, { course: "other" });
	add(sample, 3, undefined, { course: "other", date: "2027-01-04" });
	expect(read().rows[0]).toMatchObject({
		initial: 3,
		missed: 2,
		other: 1,
		attended: 4,
		future: 3,
		gap: 6,
		projectedGap: 3,
		additionalNow: 2,
		additionalAfterPlanned: 0,
		absenceMargin: 1,
		pendingUnits: 1,
		unknownUnits: 1,
		unscheduled: 0,
		provisionalGap: 4,
		assignments: 4,
		provisionalExtra: 0,
	});
});
test("unconfirmed attendance and zero recognized units lead to different estimates", () => {
	const { add, read } = fixture(sample);
	add(sample, 2, { status: "partial", creditedUnits: null });
	add(sample, 2);
	expect(read().rows[0]).toMatchObject({
		attended: 0,
		missed: 0,
		assignments: 3,
	});
	add(sample, 2, { status: "partial", creditedUnits: 0 });
	expect(read().rows[0]).toMatchObject({
		attended: 0,
		missed: 2,
		assignments: 4,
		provisionalExtra: 1,
	});
});

test("unconfigured limits never imply a positive allowance or a zero allowance", () => {
	const { read } = fixture(
		{ ...sample, exemptionLimit: null },
		{ ...sample, id: crypto.randomUUID(), name: "Zero", exemptionLimit: 0 },
	);
	const state = read();
	expect(state.rows[0]).toMatchObject({
		provisionalExtra: null,
		assignments: 3,
		additionalNow: null,
		additionalAfterPlanned: null,
		absenceMargin: null,
	});
	expect(state.rows[1]).toMatchObject({
		provisionalExtra: 3,
		assignments: 0,
		additionalNow: 10,
		additionalAfterPlanned: 10,
		absenceMargin: 0,
	});
	expect(state).toMatchObject({
		unknownLimits: 1,
		assignments: 3,
		additionalNow: 10,
		provisionalExtra: 3,
	});
});
test("credit or plans in one subject cannot offset another subject's shortage", () => {
	const extra = {
		...sample,
		id: crypto.randomUUID(),
		name: "Science",
		requiredUnits: 2,
		scheduledUnits: 4,
		exemptionLimit: 1,
	};
	const { add, read } = fixture(extra, sample);
	add(extra, 4, { status: "present" });
	add(extra, 12, undefined, { date: "2027-01-10", course: "other" });
	add(sample, 1, undefined, { date: "2026-12-20" });
	const state = read();
	expect(state).toMatchObject({
		attended: 4,
		progress: 2,
		required: 12,
		gap: 10,
		projectedGap: 9,
		future: 13,
		plannedProgress: 1,
		assignments: 3,
		additionalAfterPlanned: 5,
	});
	expect(state.rows[0]).toMatchObject({
		absenceMargin: 12,
		assignments: 0,
		gap: 0,
	});
	expect(state.upcoming.map((l) => l.date)).toEqual([
		"2026-12-20",
		"2027-01-10",
	]);
});
test("classes move from plans to ongoing to unconfirmed only at their actual times", () => {
	const { add, read } = fixture(sample);
	add(sample, 2, undefined, { date: "2026-12-14" });
	for (const status of ["cancelled", "considering", "consulting"] as const) {
		add(sample, 3, undefined, {
			course: "other",
			status,
			date: `2026-12-${status === "cancelled" ? 16 : status === "considering" ? 17 : 18}`,
		});
	}
	expect(read("2026-12-14T08:59")).toMatchObject({ future: 2, unconfirmed: 0 });
	expect(read()).toMatchObject({
		future: 0,
		unconfirmed: 0,
		attended: 0,
		assignments: 3,
	});
	expect(read().inProgress).toHaveLength(1);
	expect(read("2026-12-14T10:40")).toMatchObject({
		future: 0,
		unconfirmed: 1,
		unknownUnits: 2,
		attended: 0,
		assignments: 3,
	});
	expect(read("2027-01-01T00:00").unconfirmed).toBe(1);
});
test("a surplus in the own schedule absorbs a missed unit before any assignment is needed", () => {
	const { add, read } = fixture({ ...sample, requiredUnits: 5 });
	add(sample, 1, { status: "absent" });
	expect(read().assignments).toBe(0);
	add(sample, 2, { status: "absent" });
	expect(read().assignments).toBe(1);
});
