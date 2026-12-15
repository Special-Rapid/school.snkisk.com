import { expect, test } from "vitest";
import { z } from "zod";
import { review, row } from "../domain/review";
import { changeTerm, emptyTerm } from "../domain/term";
import { readRecords, records, summary } from "./records";

const course = {
	kind: "subject",
	name: "数学Ⅰ",
	credits: 2,
	required: 4,
	scheduled: 6,
	limit: null,
};
const lesson = {
	kind: "lesson",
	name: "数学Ⅰ",
	date: "2027-06-10",
	start: "12:00",
	end: "13:00",
	units: 1,
	course: "own",
	location: "校舎",
};
test("the AI contract separates course totals from lesson units", () => {
	const schema = z.toJSONSchema(records, { target: "draft-7" });
	expect(schema).toMatchObject({
		type: "object",
		properties: {
			items: {
				items: {
					anyOf: [
						{
							required: [
								"kind",
								"name",
								"credits",
								"required",
								"scheduled",
								"limit",
							],
						},
						{
							required: [
								"kind",
								"name",
								"date",
								"start",
								"end",
								"units",
								"location",
								"course",
							],
						},
					],
				},
			},
		},
	});
	expect(
		records.safeParse({ items: [{ ...course, credits: "" }] }).success,
	).toBe(false);
	expect(
		records.safeParse({ items: [{ ...lesson, credits: 1 }] }).success,
	).toBe(false);
});
test("convert separate AI candidates into unselected editable rows before a reviewed save", () => {
	const [a, b, c] = readRecords({
		items: [
			course,
			{
				...course,
				name: "別科目",
				credits: null,
				required: 0,
				scheduled: null,
				limit: 0,
			},
			lesson,
		],
	}).items.map(row);
	expect(a).toMatchObject({
		name: "数学Ⅰ",
		credits: "2",
		required: "4",
		scheduled: "6",
		limit: "",
		units: "",
		selected: false,
	});
	expect(b).toMatchObject({
		credits: "",
		required: "0",
		scheduled: "",
		limit: "0",
	});
	expect(c).toMatchObject({ units: "1", credits: "", required: "" });
	const term = emptyTerm();
	expect(review(term, b).entry).toBeUndefined();
	const entry = review(term, a).entry;
	if (!entry) throw Error("missing entry");
	const saved = changeTerm(term, { kind: "import", entries: [entry] });
	expect(saved.subjects[0]).toMatchObject({
		credits: 2,
		requiredUnits: 4,
		scheduledUnits: 6,
		exemptionLimit: null,
	});
	expect(review(saved, a).entry).toBeUndefined();
});
test("retain only bounded numbers, kinds and missing flags", () => {
	const items = readRecords({
		items: [{ ...course, credits: 123456789, scheduled: 0 }, lesson],
	}).items;
	expect(items.map(summary)).toEqual([
		{
			kind: "subject",
			missingName: false,
			credits: "out_of_range",
			required: 4,
			scheduled: 0,
			limit: null,
		},
		{
			kind: "lesson",
			missingName: false,
			missingDate: false,
			missingStart: false,
			missingEnd: false,
			units: 1,
			missingLocation: false,
			missingCourse: false,
		},
	]);
});
