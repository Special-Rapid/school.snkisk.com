import { expect, test } from "vitest";
import { type Attendance, attendance, earned, timing } from "./attendance";
import type { Lesson } from "./lesson";
import {
	changeTerm,
	emptyTerm,
	InvalidChange,
	type Term,
	termData,
} from "./term";

const sample = {
	id: crypto.randomUUID(),
	name: "Course",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: 3,
};
const lesson: Lesson = {
	id: crypto.randomUUID(),
	subjectId: sample.id,
	course: "own",
	status: "confirmed",
	date: "2026-12-12",
	start: "09:00",
	end: "10:40",
	units: 2,
	location: "Gym",
};
const original = { ...emptyTerm(), subjects: [sample], lessons: [lesson] };
const end = "2026-12-12T10:40";
function mark(term: Term, value: Attendance | null, now = end) {
	return changeTerm(term, { kind: "setAttendance", id: lesson.id, value }, now);
}
test("records only confirmed classes at or after the end minute", () => {
	expect(timing(lesson, "2026-12-12T08:59")).toBe("upcoming");
	expect(timing(lesson, "2026-12-12T09:00")).toBe("inProgress");
	expect(timing(lesson, end)).toBe("ended");
	expect(() =>
		mark(original, { status: "present" }, "2026-12-12T10:39"),
	).toThrow(InvalidChange);
	expect(() => mark(emptyTerm(), { status: "present" })).toThrow(InvalidChange);
	for (const status of ["cancelled", "considering", "consulting"] as const) {
		const entry = { ...lesson, course: "other", status } as const;
		expect(timing(entry, end)).toBe("excluded");
		expect(() =>
			mark({ ...original, lessons: [entry] }, { status: "absent" }),
		).toThrow(InvalidChange);
	}
	expect(mark(original, { status: "present" }).records).toHaveLength(1);
});

test("pending and zero partial credits remain distinct and corrections replace previous marks", () => {
	expect(earned(lesson, undefined)).toBeNull();
	let term: Term = original;
	for (const [value, expected] of [
		[{ status: "partial", creditedUnits: null }, null],
		[{ status: "partial", creditedUnits: 0 }, 0],
		[{ status: "partial", creditedUnits: 1 }, 1],
		[{ status: "partial", creditedUnits: 2 }, 2],
		[{ status: "absent" }, 0],
		[{ status: "present" }, 2],
	] as const) {
		term = mark(term, value);
		expect(term.records).toEqual([{ lessonId: lesson.id, value }]);
		expect(earned(lesson, term.records[0].value)).toBe(expected);
	}
	expect(mark(term, null)).toEqual(original);
	expect(() => mark(original, null)).toThrow(InvalidChange);
});

test("rejects incompatible marks and inconsistent stored records", () => {
	for (const value of [
		{ status: "partial" },
		{ status: "partial", creditedUnits: -1 },
		{ status: "partial", creditedUnits: 0.5 },
		{ status: "absent", creditedUnits: 1 },
		{ status: "present", units: 1 },
	]) {
		expect(attendance.safeParse(value).success).toBe(false);
	}
	expect(() => mark(original, { status: "partial", creditedUnits: 3 })).toThrow(
		InvalidChange,
	);
	const saved = mark(original, { status: "present" });
	expect(
		termData.safeParse({
			...saved,
			records: [...saved.records, ...saved.records],
		}).success,
	).toBe(false);
	expect(termData.safeParse({ ...saved, lessons: [] }).success).toBe(false);
});

test("only location may change while a mark exists, including a pending credit", () => {
	const saved = mark(original, { status: "partial", creditedUnits: null });
	const corrected = changeTerm(saved, {
		kind: "editLesson",
		value: { ...lesson, location: "Room 2" },
	});
	expect(corrected.records).toEqual(saved.records);
	for (const patch of [
		{ date: "2026-12-13" },
		{ start: "09:01" },
		{ end: "10:41" },
		{ subjectId: crypto.randomUUID() },
		{ units: 1 },
		{ course: "other" },
		{ status: "cancelled" },
	] as const) {
		expect(() =>
			changeTerm(saved, { kind: "editLesson", value: { ...lesson, ...patch } }),
		).toThrow(/未確認/);
	}
	expect(() =>
		changeTerm(saved, { kind: "removeLesson", id: lesson.id }),
	).toThrow(InvalidChange);
	expect(
		changeTerm(mark(saved, null), { kind: "removeLesson", id: lesson.id })
			.lessons,
	).toEqual([]);
});
