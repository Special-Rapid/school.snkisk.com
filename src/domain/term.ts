import { z } from "zod";
import { attendance, canCorrectLocation, timing } from "./attendance.ts";
import { byTime, japanTime, lesson } from "./lesson.ts";
import { subject, units } from "./subject.ts";

export const termId = "2026-fall";
export const academicTerm = z.string().regex(/^20[0-9]{2}-(spring|fall)$/);
export function termLabel(id: string) {
	return `${id.slice(0, 4)}年度 ${id.endsWith("spring") ? "前期" : "後期"}`;
}
export const courseName = z.string().trim().max(60);
export const events = {
	import: "書類の取り込み",
	setCourse: "所属コースの変更",
	setReminder: "通知設定の変更",
	setWork: "課題の記録",
	setAttendance: "出欠の変更",
	addSubject: "科目の追加",
	editSubject: "科目の編集",
	removeSubject: "科目の削除",
	addLesson: "予定の追加",
	editLesson: "予定の編集",
	removeLesson: "予定の削除",
};

export const coursework = z
	.strictObject({
		completed: units,
		submitted: units,
		recognized: units,
	})
	.refine((x) => x.recognized <= x.submitted && x.submitted <= x.completed);
export type Coursework = z.infer<typeof coursework>;
export const noWork: Coursework = { completed: 0, submitted: 0, recognized: 0 };
const reminderMinutes = z.literal([-1, 0, 15, 60]);
const contents = z.strictObject({
	format: z.literal(1),
	work: z
		.array(z.strictObject({ subjectId: z.uuid(), counts: coursework }))
		.default([]),
	subjects: z.array(subject),
	lessons: z.array(lesson).default([]),
	records: z
		.array(z.strictObject({ lessonId: z.uuid(), value: attendance }))
		.default([]),
	reminderMinutes: reminderMinutes.optional(),
	courseName: courseName.optional(),
	recent: z
		.array(
			z.strictObject({
				version: units,
				kind: z.enum(Object.keys(events) as (keyof typeof events)[]),
			}),
		)
		.max(30)
		.optional(),
});
export type Term = z.infer<typeof contents>;
export const termData = contents.refine((term) => !termProblem(term));
export const snapshot = z.strictObject({
	id: academicTerm,
	version: units,
	requestId: z.uuid().nullable(),
	data: termData,
});
export type Snapshot = z.infer<typeof snapshot>;
export function emptyTerm(): Term {
	return { format: 1, work: [], subjects: [], lessons: [], records: [] };
}

const entry = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("addSubject"), value: subject }),
	z.strictObject({ kind: z.literal("editSubject"), value: subject }),
	z.strictObject({ kind: z.literal("addLesson"), value: lesson }),
	z.strictObject({ kind: z.literal("editLesson"), value: lesson }),
]);
export type Entry = z.infer<typeof entry>;
const change = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("import"),
		entries: z.array(entry).min(1).max(20),
	}),
	z.strictObject({ kind: z.literal("setCourse"), value: courseName }),
	z.strictObject({ kind: z.literal("setReminder"), value: reminderMinutes }),
	z.strictObject({
		kind: z.literal("setWork"),
		id: z.uuid(),
		value: coursework,
	}),
	z.strictObject({ kind: z.literal("addSubject"), value: subject }),
	z.strictObject({ kind: z.literal("editSubject"), value: subject }),
	z.strictObject({ kind: z.literal("removeSubject"), id: z.uuid() }),
	z.strictObject({ kind: z.literal("addLesson"), value: lesson }),
	z.strictObject({ kind: z.literal("editLesson"), value: lesson }),
	z.strictObject({ kind: z.literal("removeLesson"), id: z.uuid() }),
	z.strictObject({
		kind: z.literal("setAttendance"),
		id: z.uuid(),
		value: attendance.nullable(),
	}),
]);
export type Change = z.infer<typeof change>;
export const mutation = z.strictObject({
	id: academicTerm,
	version: units,
	requestId: z.uuid(),
	change,
});
export type Mutation = z.infer<typeof mutation>;
export class InvalidChange extends Error {}

function termProblem({ subjects, lessons, records, work }: Term) {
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
	const tracked = new Set<string>();
	let total = 0;
	for (const { subjectId, counts } of work) {
		if (
			!remaining.has(subjectId) ||
			tracked.has(subjectId) ||
			!coursework.safeParse(counts).success ||
			!counts.completed
		)
			return "課題の記録と科目を確認してください。";
		tracked.add(subjectId);
		total += counts.completed;
		if (!Number.isSafeInteger(total)) return "課題の合計が大きすぎます。";
	}
	const ids = new Map<string, Term["lessons"][number]>(),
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
		ids.set(item.id, item);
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
	const marked = new Set<string>();
	for (const { lessonId, value } of records) {
		const item = ids.get(lessonId);
		if (item?.status !== "confirmed" || marked.has(lessonId))
			return "出欠と予定の対応を確認してください。";
		marked.add(lessonId);
		if (
			value.status === "partial" &&
			value.creditedUnits !== null &&
			value.creditedUnits > item.units
		)
			return "認定時間は授業の単位時間以下にしてください。";
	}
}

function applyChange(term: Term, action: Change, now: string): Term {
	const { subjects, lessons } = term;
	switch (action.kind) {
		case "import": {
			if (
				new Set(action.entries.map((row) => row.value.id)).size !==
				action.entries.length
			)
				throw new InvalidChange("同じ項目の変更が複数あります。");
			return action.entries.reduce(
				(data, row) => applyChange(data, row, now),
				term,
			);
		}
		case "setCourse":
			return { ...term, courseName: courseName.parse(action.value) };
		case "setReminder":
			return { ...term, reminderMinutes: reminderMinutes.parse(action.value) };
		case "setWork": {
			if (!subjects.some((s) => s.id === action.id))
				throw new InvalidChange("科目が見つかりません。");
			const counts = coursework.parse(action.value);
			const work = term.work.filter((x) => x.subjectId !== action.id);
			if (counts.completed) work.push({ subjectId: action.id, counts });
			return { ...term, work };
		}
		case "removeSubject":
			if (term.work.some((x) => x.subjectId === action.id))
				throw new InvalidChange("課題の記録がある科目は削除できません。");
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
		case "setAttendance": {
			const item = lessons.find((l) => l.id === action.id);
			if (!item || timing(item, now) !== "ended")
				throw new InvalidChange("出欠は終了した確定授業にのみ記録できます。");
			const records = term.records.filter((r) => r.lessonId !== item.id);
			if (action.value)
				records.push({ lessonId: item.id, value: action.value });
			else if (records.length === term.records.length)
				throw new InvalidChange("この授業の出欠はすでに未確認です。");
			return { ...term, records };
		}
		case "addLesson":
			return { ...term, lessons: [...lessons, action.value] };
		case "editLesson":
		case "removeLesson": {
			const id = action.kind === "editLesson" ? action.value.id : action.id;
			const record = lessons.find((item) => item.id === id);
			if (!record) throw new InvalidChange("予定が見つかりません。");
			if (
				term.records.some((r) => r.lessonId === id) &&
				(action.kind === "removeLesson" ||
					!canCorrectLocation(record, action.value))
			)
				throw new InvalidChange(
					"出欠を未確認に戻すと、予定を変更・削除できます。",
				);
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
export function changeTerm(
	term: Term,
	action: Change,
	now = japanTime(),
): Term {
	const updated = applyChange(term, action, now);
	const problem = termProblem(updated);
	if (problem) throw new InvalidChange(problem);
	return updated;
}

export function revise(previous: Snapshot, change: Change): Term {
	const data = changeTerm(previous.data, change);
	const event = { version: previous.version + 1, kind: change.kind };
	return termData.parse({
		...data,
		recent: [event, ...(previous.data.recent ?? [])].slice(0, 30),
	});
}
