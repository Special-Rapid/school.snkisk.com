import type { Candidate } from "./document";
import { lesson } from "./lesson";
import { parseUnits, subject } from "./subject";
import type { Entry, Term } from "./term";

export type Row = Candidate & { id: string; target: string; selected: boolean };
export const row = (item: Candidate): Row => ({
	...item,
	id: crypto.randomUUID(),
	target: "",
	selected: false,
});
export function blank(): Row {
	return row({
		kind: "subject",
		name: "",
		credits: "",
		required: "",
		scheduled: "",
		limit: "",
		date: "",
		start: "",
		end: "",
		location: "",
		units: "",
		course: "",
	});
}
const key = (name: string) => name.normalize("NFKC").trim().toLowerCase();
export function enrolled(data: Term, name: string) {
	return data.subjects.find((s) => key(s.name) === key(name));
}
export function review(data: Term, r: Row): { note: string; entry?: Entry } {
	const current = enrolled(data, r.name);
	if (r.kind === "subject") {
		const parsed = subject.safeParse({
			id: current?.id ?? r.id,
			name: current?.name ?? r.name,
			credits: r.credits.trim() ? parseUnits(r.credits) : current?.credits,
			requiredUnits: parseUnits(r.required),
			scheduledUnits: parseUnits(r.scheduled),
			exemptionLimit: r.limit.trim()
				? parseUnits(r.limit)
				: (current?.exemptionLimit ?? null),
		});
		if (!parsed.success)
			return {
				note: "科目名と必要・実施時間を入力し、単位数と免除上限を確認してください。",
			};
		const value = parsed.data;
		if (current) {
			if (
				current.credits === value.credits &&
				current.requiredUnits === value.requiredUnits &&
				current.scheduledUnits === value.scheduledUnits &&
				current.exemptionLimit === value.exemptionLimit
			)
				return { note: "登録済みの科目です。" };
			return {
				entry: { kind: "editSubject", value },
				note: `変更前　${current.credits ?? "未定"}単位、必要 ${current.requiredUnits}、実施 ${current.scheduledUnits}、免除上限 ${current.exemptionLimit ?? "未定"}。空欄の単位数・上限は維持します。`,
			};
		}
		return {
			entry: { kind: "addSubject", value },
			note: "履修科目に追加します。",
		};
	}
	if (!current)
		return { note: "履修対象外です。登録済みの科目名を入力してください。" };
	const target = data.lessons.find(
		(l) => l.id === r.target && l.subjectId === current.id,
	);
	if (r.kind !== "lesson" && !target)
		return { note: "変更する予定を選んでください。" };
	if (r.kind === "cancel" && target)
		return target.status === "cancelled"
			? { note: "すでに中止されています。" }
			: {
					entry: {
						kind: "editLesson",
						value: { ...target, status: "cancelled" },
					},
					note: "選んだ予定を中止します。",
				};
	const parsed = lesson.safeParse({
		id: target?.id ?? r.id,
		subjectId: current.id,
		date: r.date,
		start: r.start,
		end: r.end,
		location: r.location,
		units: parseUnits(r.units),
		course: r.course,
		status:
			target?.status ?? (r.course === "other" ? "considering" : "confirmed"),
	});
	if (!parsed.success || (target && target.course !== r.course))
		return {
			note: "日付、開始・終了時刻、単位時間とコースを確認してください。コースの変更は予定画面で行えます。",
		};
	const value = parsed.data;
	const sameDay = data.lessons.filter(
		(l) =>
			l.subjectId === current.id &&
			l.course === value.course &&
			l.date === value.date &&
			l.id !== value.id,
	);
	const duplicate = sameDay.find(
		(l) => l.start === value.start && l.end === value.end,
	);
	if (duplicate)
		return {
			note:
				duplicate.location === value.location && duplicate.units === value.units
					? "同じ予定があります。"
					: "同時刻の予定があります。「変更」で場所や時間を訂正できます。",
		};
	if (target) {
		if (target.status === "cancelled")
			return { note: "中止済みです。再開は予定画面で行えます。" };
		if (JSON.stringify(value) === JSON.stringify(target))
			return { note: "変更がありません。" };
		return {
			entry: { kind: "editLesson", value },
			note: "選んだ予定を入力内容で更新します。場所が空欄の場合は未設定になります。",
		};
	}
	return {
		entry: { kind: "addLesson", value },
		note:
			(sameDay.length
				? "同日に同じ科目があります。時刻の変更なら「変更」を選んでください。"
				: "") +
			(value.course === "other"
				? "別コースの検討中として追加します。"
				: "自コースの確定予定に追加します。"),
	};
}
