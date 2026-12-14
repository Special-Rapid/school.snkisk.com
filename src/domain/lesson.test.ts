import { expect, test } from "vitest";
import { japanTime, type Lesson, lesson, ownUnits } from "./lesson";
import {
	changeTerm,
	emptyTerm,
	InvalidChange,
	snapshot,
	termData,
	termId,
} from "./term";

const one = {
	id: crypto.randomUUID(),
	name: "Physical Education",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: 4,
};
const two = { ...one, id: crypto.randomUUID(), name: "Science" };
const data = { ...emptyTerm(), subjects: [one, two] };
const item: Lesson = {
	id: crypto.randomUUID(),
	subjectId: one.id,
	course: "own",
	status: "confirmed",
	date: "2026-12-15",
	start: "09:00",
	end: "10:30",
	units: 2,
	location: "",
};
const saved = changeTerm(data, { kind: "addLesson", value: item });
const next = {
	...item,
	id: crypto.randomUUID(),
	start: item.end,
	end: "11:20",
};
test("Japan dates do not depend on the machine's timezone", () => {
	expect(japanTime(new Date("2026-12-31T15:00Z"))).toBe("2027-01-01T00:00");
	expect(japanTime(new Date("2026-12-31T14:59:59Z"))).toBe("2026-12-31T23:59");
});

test("requires a real calendar day, ordered times, whole units and a valid course status", () => {
	expect(lesson.safeParse({ ...item, date: "2028-02-29" }).success).toBe(true);
	for (const invalid of [
		{ date: "2025-02-29" },
		{ date: "2026-13-01" },
		{ date: "0000-01-01" },
		{ date: "2026-12-1" },
		{ start: "9:00" },
		{ end: "24:00" },
		{ start: "09:00:30" },
		{ end: "09:00" },
		{ end: "08:59" },
		{ units: 0 },
		{ units: 0.5 },
		{ status: "consulting" },
		{ course: "mixed" },
		{ location: "a".repeat(101) },
	]) {
		expect(lesson.safeParse({ ...item, ...invalid }).success).toBe(false);
	}
});

test("keeps a subject total separate from its slots and checks edits in both directions", () => {
	const full = changeTerm(saved, {
		kind: "addLesson",
		value: { ...next, units: 5 },
	});
	expect(ownUnits(full.lessons, one.id)).toBe(7);
	expect(full.subjects).toEqual([one, two]);
	expect(() =>
		changeTerm(full, {
			kind: "editSubject",
			value: { ...one, scheduledUnits: 6 },
		}),
	).toThrow(/実施時間/);
	expect(() =>
		changeTerm(full, { kind: "editLesson", value: { ...next, units: 6 } }),
	).toThrow(/実施時間/);
	const cancelled = changeTerm(full, {
		kind: "editLesson",
		value: { ...next, status: "cancelled" },
	});
	expect(ownUnits(cancelled.lessons, one.id)).toBe(2);
	const replaced = changeTerm(cancelled, {
		kind: "addLesson",
		value: { ...next, id: crypto.randomUUID(), start: "10:31" },
	});
	expect(() =>
		changeTerm(replaced, { kind: "editLesson", value: next }),
	).toThrow(/重な/);
});

test("prevents duplicate candidates and clashes across subjects while allowing adjacent classes", () => {
	const candidate: Lesson = {
		...item,
		id: crypto.randomUUID(),
		subjectId: two.id,
		course: "other",
		status: "considering",
	};
	const planned = changeTerm(saved, { kind: "addLesson", value: candidate });
	expect(() =>
		changeTerm(planned, {
			kind: "addLesson",
			value: { ...candidate, id: crypto.randomUUID(), status: "consulting" },
		}),
	).toThrow(/同じ予定/);
	expect(() =>
		changeTerm(planned, {
			kind: "editLesson",
			value: { ...candidate, status: "confirmed" },
		}),
	).toThrow(/重な/);
	const moved = changeTerm(planned, {
		kind: "editLesson",
		value: { ...candidate, start: item.end, end: "11:30", status: "confirmed" },
	});
	expect(moved.lessons).toHaveLength(2);
	expect(ownUnits(moved.lessons, two.id)).toBe(0);
	expect(() =>
		changeTerm(moved, {
			kind: "addLesson",
			value: { ...next, start: "08:55", end: "11:31" },
		}),
	).toThrow(/重な/);
});

test("rejects orphans and preserves even cancelled lessons until explicitly deleted", () => {
	const cancelled = changeTerm(saved, {
		kind: "editLesson",
		value: { ...item, status: "cancelled" },
	});
	expect(() =>
		changeTerm(cancelled, { kind: "removeSubject", id: one.id }),
	).toThrow(InvalidChange);
	expect(() =>
		changeTerm(cancelled, {
			kind: "editLesson",
			value: { ...item, subjectId: crypto.randomUUID() },
		}),
	).toThrow(InvalidChange);
	expect(() =>
		changeTerm(saved, { kind: "removeLesson", id: next.id }),
	).toThrow(InvalidChange);
	expect(() => changeTerm(saved, { kind: "editLesson", value: next })).toThrow(
		InvalidChange,
	);
	const cleared = changeTerm(cancelled, { kind: "removeLesson", id: item.id });
	expect(
		changeTerm(cleared, { kind: "removeSubject", id: one.id }).subjects,
	).toEqual([two]);
});

test("reads prior terms and fails closed on inconsistent stored data", () => {
	expect(termData.parse({ format: 1, subjects: [one, two] })).toEqual(data);
	for (const contents of [
		{ ...saved, subjects: [] },
		{ ...saved, lessons: [item, item] },
		{ ...saved, subjects: [one, one] },
	]) {
		expect(
			snapshot.safeParse({
				id: termId,
				version: 0,
				requestId: null,
				data: contents,
			}).success,
		).toBe(false);
	}
});
