import { expect, test } from "vitest";
import { buildProgress } from "./calculation/progress";
import {
	changeTerm,
	emptyTerm,
	InvalidChange,
	mutation,
	termData,
	termId,
} from "./term";

const id = crypto.randomUUID(),
	subject = {
		id,
		name: "Math",
		requiredUnits: 10,
		scheduledUnits: 7,
		exemptionLimit: 4,
	};
const before = changeTerm(emptyTerm(), { kind: "addSubject", value: subject });
const value = { completed: 3, submitted: 2, recognized: 1 };
const change = { kind: "setWork", id, value } as const;
const saved = changeTerm(before, change);
const now = "2026-12-15T12:00";
test("older terms default to no work and only recognized credit reduces uncovered units", () => {
	expect(termData.parse({ format: 1, subjects: [subject] })).toEqual(before);
	expect(buildProgress(saved, now)).toMatchObject({
		remaining: 1,
		recognized: 1,
		unconfirmedWork: 1,
		afterRecognition: 9,
		assignments: 3,
	});
});
test("a correction can drop the estimate to zero and restore it without rewriting submissions", () => {
	const lesson = {
		id: crypto.randomUUID(),
		subjectId: id,
		course: "other",
		status: "confirmed",
		date: "2026-11-01",
		start: "10:00",
		end: "12:00",
		location: "",
		units: 3,
	} as const;
	const term = changeTerm(saved, { kind: "addLesson", value: lesson });
	const attendance = {
		kind: "setAttendance",
		id: lesson.id,
		value: { status: "present" },
	} as const;
	const full = changeTerm(term, attendance, now);
	expect(buildProgress(full, now)).toMatchObject({
		remaining: 0,
		submitted: 2,
		assignments: 0,
	});
	const corrected = changeTerm(
		full,
		{ ...attendance, value: { status: "absent" } },
		now,
	);
	expect(buildProgress(corrected, now)).toMatchObject({
		remaining: 1,
		submitted: 2,
		assignments: 3,
	});
	expect(corrected.work).toEqual(saved.work);
});
test("surplus work cannot hide a shortfall or exceed a lowered credit limit", () => {
	const excess = changeTerm(before, {
		...change,
		value: { completed: 20, submitted: 20, recognized: 20 },
	});
	const pair = changeTerm(excess, {
		kind: "addSubject",
		value: {
			...subject,
			id: crypto.randomUUID(),
			name: "Other",
			exemptionLimit: null,
		},
	});
	expect(buildProgress(pair, now)).toMatchObject({
		remaining: 3,
		afterRecognition: 16,
		unknownLimits: 1,
	});
	const zero = changeTerm(excess, {
		kind: "editSubject",
		value: { ...subject, exemptionLimit: 0 },
	});
	expect(buildProgress(zero, now)).toMatchObject({
		afterRecognition: 10,
		recognized: 20,
		provisionalExtra: 3,
	});
});
test("invalid counts, foreign and duplicate entries cannot become persisted work", () => {
	for (const invalid of [
		{ submitted: 4 },
		{ recognized: 3 },
		{ completed: 3.5 },
		{ recognized: -1 },
		{ completed: Number.MAX_SAFE_INTEGER + 1 },
	]) {
		expect(
			mutation.safeParse({
				id: termId,
				version: 0,
				requestId: crypto.randomUUID(),
				change: { ...change, value: { ...value, ...invalid } },
			}).success,
		).toBe(false);
	}
	expect(() => changeTerm(emptyTerm(), change)).toThrow(InvalidChange);
	expect(
		termData.safeParse({ ...saved, work: saved.work.concat(saved.work) })
			.success,
	).toBe(false);
	expect(() => changeTerm(saved, { kind: "removeSubject", id })).toThrow(
		InvalidChange,
	);
	const reset = changeTerm(saved, {
		...change,
		value: { completed: 0, submitted: 0, recognized: 0 },
	});
	expect(changeTerm(reset, { kind: "removeSubject", id })).toEqual(emptyTerm());
});
