import { z } from "zod";
import { byTime, lesson } from "./lesson.ts";
import { subject, units } from "./subject.ts";

export const termId = "2026-fall";
export const termName = "2026年度 後期";
const contents = z.strictObject({
	format: z.literal(1),
	subjects: z.array(subject),
	lessons: z.array(lesson).default([]),
});
export type Term = z.infer<typeof contents>;
export const termData = contents.refine((term) => !termProblem(term));
export const snapshot = z.strictObject({
	id: z.literal(termId),
	version: units,
	requestId: z.uuid().nullable(),
	data: termData,
});
export type Snapshot = z.infer<typeof snapshot>;
export function emptyTerm(): Term {
	return { format: 1, subjects: [], lessons: [] };
}

const change = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("addSubject"), value: subject }),
	z.strictObject({ kind: z.literal("editSubject"), value: subject }),
	z.strictObject({ kind: z.literal("removeSubject"), id: z.uuid() }),
	z.strictObject({ kind: z.literal("addLesson"), value: lesson }),
	z.strictObject({ kind: z.literal("editLesson"), value: lesson }),
	z.strictObject({ kind: z.literal("removeLesson"), id: z.uuid() }),
]);
export type Change = z.infer<typeof change>;
export const mutation = z.strictObject({
	id: z.literal(termId),
	version: units,
	requestId: z.uuid(),
	change,
});
export type Mutation = z.infer<typeof mutation>;
export class InvalidChange extends Error {}

function termProblem({ subjects, lessons }: Term) {
	if (subjects.length > 100) return "この試作版では100科目まで登録できます。";
	if (lessons.length > 1000)
		return "この試作版では予定を1,000件まで登録できます。";
	const names = new Set<string>();
	const remaining = new Map<string, number>();
	let required = 0,
		scheduled = 0,
		confirmed = 0;
	const overflow = "時間の合計が大きすぎます。入力を確認してください。";
	for (const item of subjects) {
		if (remaining.has(item.id)) return "同じ科目がすでに登録されています。";
		const key = item.name.normalize("NFKC").trim().toLowerCase();
		if (names.has(key))
			return "同じ名前の科目があります。科目名を変更してください。";
		names.add(key);
		remaining.set(item.id, item.scheduledUnits);
		required += item.requiredUnits;
		scheduled += item.scheduledUnits;
		if (!Number.isSafeInteger(required) || !Number.isSafeInteger(scheduled))
			return overflow;
	}
	const ids = new Set<string>(),
		slots = new Set<string>();
	let lastEnd = "";
	for (const item of [...lessons].sort(byTime)) {
		const available = remaining.get(item.subjectId);
		if (available === undefined) return "履修科目を確認してください。";
		const slot = [
			item.subjectId,
			item.course,
			item.date,
			item.start,
			item.end,
		].join("/");
		if (ids.has(item.id) || slots.has(slot))
			return "同じ予定がすでにあります。登録済みの予定を編集してください。";
		ids.add(item.id);
		slots.add(slot);
		if (item.status !== "confirmed") continue;
		if (item.date + item.start < lastEnd)
			return "確定した授業と時間が重なっています。日時を確認してください。";
		lastEnd = item.date + item.end;
		confirmed += item.units;
		if (!Number.isSafeInteger(confirmed)) return overflow;
		if (item.course === "own") {
			if (item.units > available)
				return "登録する授業の合計が自コースの実施時間を超えます。科目の実施時間か授業の単位時間を見直してください。";
			remaining.set(item.subjectId, available - item.units);
		}
	}
}

function applyChange(term: Term, action: Change): Term {
	const { subjects, lessons } = term;
	switch (action.kind) {
		case "removeSubject":
			if (!subjects.some((s) => s.id === action.id))
				throw new InvalidChange("科目が見つかりません。");
			if (lessons.some((l) => l.subjectId === action.id))
				throw new InvalidChange("この科目には予定があるため削除できません。");
			return { ...term, subjects: subjects.filter((s) => s.id !== action.id) };
		case "addSubject":
			return { ...term, subjects: [...subjects, action.value] };
		case "editSubject":
			if (!subjects.some((s) => s.id === action.value.id))
				throw new InvalidChange("科目が見つかりません。");
			return {
				...term,
				subjects: subjects.map((s) =>
					s.id === action.value.id ? action.value : s,
				),
			};
		case "addLesson":
			return { ...term, lessons: [...lessons, action.value] };
		case "editLesson":
		case "removeLesson": {
			const id = action.kind === "editLesson" ? action.value.id : action.id;
			const record = lessons.find((item) => item.id === id);
			if (!record) throw new InvalidChange("予定が見つかりません。");
			return {
				...term,
				lessons:
					action.kind === "editLesson"
						? lessons.map((item) => (item.id === id ? action.value : item))
						: lessons.filter((item) => item.id !== id),
			};
		}
	}
}
export function changeTerm(term: Term, action: Change): Term {
	const updated = applyChange(term, action);
	const problem = termProblem(updated);
	if (problem) throw new InvalidChange(problem);
	return updated;
}
