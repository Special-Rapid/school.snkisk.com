import { expect, test } from "vitest";
import { blank, type Row, review } from "./review";
import {
	changeTerm,
	type Entry,
	emptyTerm,
	InvalidChange,
	type Term,
} from "./term";

const subject = {
	...blank(),
	name: "数学",
	credits: "３",
	required: "4",
	scheduled: "4",
};
function entry(data: Term, r: Row): Entry {
	const out = review(data, r);
	if (!out.entry) throw Error(out.note);
	return out.entry;
}
const empty = emptyTerm();
const data = changeTerm(empty, entry(empty, subject));
const lesson: Row = {
	...blank(),
	name: "数学",
	kind: "lesson",
	date: "2027-01-05",
	start: "10:00",
	end: "11:00",
	location: "A",
	units: "2",
	course: "own",
};
const full = changeTerm(data, entry(data, lesson));
test("unmatched, unknown and duplicate candidates cannot be selected", () => {
	expect(review(empty, lesson).entry).toBeUndefined();
	expect(review(data, subject).entry).toBeUndefined();
	expect(review(data, { ...lesson, units: "" }).entry).toBeUndefined();
	expect(
		review(full, { ...lesson, id: crypto.randomUUID(), location: "B" }).entry,
	).toBeUndefined();
	expect(review(full, { ...lesson, kind: "cancel" }).entry).toBeUndefined();
	expect(
		review(full, { ...lesson, kind: "change", target: lesson.id }).entry,
	).toBeUndefined();
});
test("explicit correction and cancellation retain the chosen identity", () => {
	const entries = [
		entry(full, { ...subject, credits: "", required: "5" }),
		entry(full, {
			...lesson,
			kind: "change",
			target: lesson.id,
			location: "B",
		}),
	];
	const updated = changeTerm(full, { kind: "import", entries });
	expect(updated.subjects[0].credits).toBe(3);
	expect(updated.lessons[0].location).toBe("B");
	const cancelled = changeTerm(
		updated,
		entry(updated, { ...lesson, kind: "cancel", target: lesson.id }),
	);
	expect(cancelled.lessons[0]).toMatchObject({
		id: lesson.id,
		location: "B",
		status: "cancelled",
	});
});
test("reject a whole batch on conflict without mutating the base", () => {
	const action = entry(full, {
		...lesson,
		id: crypto.randomUUID(),
		start: "10:30",
	});
	expect(() =>
		changeTerm(full, {
			kind: "import",
			entries: [entry(full, { ...subject, required: "5" }), action],
		}),
	).toThrow(InvalidChange);
	expect(full.subjects[0].requiredUnits).toBe(4);
	expect(full.lessons).toHaveLength(1);
});
