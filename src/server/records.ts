import type { KVNamespace } from "@cloudflare/workers-types";
import { z } from "zod";
import { type Candidate, results } from "../domain/document";

const numberField = (description: string) =>
	z.number().nullable().describe(description);
const subject = z.strictObject({
	kind: z.enum(["subject"]),
	name: z.string().describe("履修科目名。ローマ数字を含め、表記を保つ。"),
	credits: numberField("単位数。○単位の数値。時間数とは別。"),
	required: numberField(
		"必要時間・必要出席時間。スクーリングで必要な単位時間数。",
	),
	scheduled: numberField(
		"自コース実施時間・実施予定時間。所属コースで実施する合計。",
	),
	limit: numberField("明記された免除上限時間のみ。記載がなければnull。"),
});
const event = z.strictObject({
	kind: z.enum(["lesson", "change", "cancel"]),
	name: z.string(),
	date: z.string(),
	start: z.string(),
	end: z.string(),
	units: numberField("その授業の単位時間数。科目の単位数ではない。"),
	location: z.string(),
	course: z.enum(["own", "other", ""]),
});
export const records = z.strictObject({
	items: z.array(z.union([subject, event])),
});
const digits = (value: number | null) => (value === null ? "" : String(value));
export function readRecords(raw: unknown) {
	const { items } = records.parse(raw);
	return results.parse({
		items: items.map(
			(item): Candidate =>
				item.kind === "subject"
					? {
							...item,
							credits: digits(item.credits),
							required: digits(item.required),
							scheduled: digits(item.scheduled),
							limit: digits(item.limit),
							date: "",
							start: "",
							end: "",
							units: "",
							location: "",
							course: "",
						}
					: {
							...item,
							units: digits(item.units),
							credits: "",
							required: "",
							scheduled: "",
							limit: "",
						},
		),
	});
}

// A new allowlisted object, never a copy of provider or user content.
function metric(value: string, max: number) {
	if (!value) return null;
	return /^\d{1,3}$/.test(value) && Number(value) <= max
		? Number(value)
		: "out_of_range";
}
export function summary(item: Candidate) {
	const missingName = !item.name.trim();
	return item.kind === "subject"
		? {
				kind: item.kind,
				missingName,
				credits: metric(item.credits, 99),
				required: metric(item.required, 999),
				scheduled: metric(item.scheduled, 999),
				limit: metric(item.limit, 999),
			}
		: {
				kind: item.kind,
				missingName,
				units: metric(item.units, 99),
				missingDate: !item.date.trim(),
				missingStart: !item.start.trim(),
				missingEnd: !item.end.trim(),
				missingLocation: !item.location.trim(),
				missingCourse: !item.course,
			};
}
export type Diagnostics = Pick<KVNamespace, "put">;
export async function recordSummaries(store: Diagnostics, items: Candidate[]) {
	const expiration = Math.floor(Date.now() / 1000) + 30 * 86400;
	await store.put(crypto.randomUUID(), JSON.stringify(items.map(summary)), {
		expiration,
	});
}
