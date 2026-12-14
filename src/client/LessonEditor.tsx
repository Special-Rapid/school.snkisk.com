import { useState } from "react";
import { type Lesson, lesson, ownUnits } from "../domain/lesson";
import { parseUnits } from "../domain/subject";
import type { Term } from "../domain/term";
import { courseNames, describe, statusName } from "./LessonRow";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import c from "./schedule.module.css";
import s from "./subject.module.css";

const labels = {
	subjectId: "科目",
	date: "日付",
	start: "開始",
	end: "終了",
	units: "単位時間",
	location: "教室・場所（任意）",
	course: "コース",
	status: "受講状況",
};
const errors = {
	subjectId: "科目を選んでください。",
	date: "日付を入力してください。",
	start: "開始時刻を入力してください。",
	end: "開始より後の終了時刻を入力してください。",
	units: "1以上の整数を入力してください。",
	location: "100文字以内で入力してください。",
	course: "コースを選んでください。",
	status: "受講状況を確認してください。",
};
type Key = keyof typeof labels;
const keys = Object.keys(labels) as Key[];

function values(date: string, subjectId: string, record?: Lesson) {
	return {
		subjectId: record?.subjectId ?? subjectId,
		date: record?.date ?? date,
		start: record?.start ?? "",
		end: record?.end ?? "",
		units: String(record?.units ?? ""),
		location: record?.location ?? "",
		course: record?.course ?? "own",
		status: record?.status ?? "confirmed",
	};
}
function summary(data: Term, record: Lesson) {
	const name =
		data.subjects.find((item) => item.id === record.subjectId)?.name ?? "";
	return describe(record, name);
}
type Props = EditorProps & {
	record?: Lesson;
	date: string;
	subjectId?: string;
};
export function LessonEditor({ record, date, subjectId, ...props }: Props) {
	const { subjects, lessons, records } = props.base.data;
	const locked = !!record && records.some((r) => r.lessonId === record.id);
	const [id] = useState(() => record?.id ?? crypto.randomUUID());
	const initial = values(date, subjectId || subjects[0]?.id || "", record);
	const [draft, setDraft] = useState(initial);
	const [validate, setValidate] = useState(false);
	const current = subjects.find((s) => s.id === draft.subjectId);
	const result = lesson.safeParse({
		id,
		...draft,
		units: parseUnits(draft.units),
		subjectId: current?.id,
	});
	const invalid = (key: Key) =>
		!!result.error?.issues.some((i) => i.path[0] === key);
	const dirty = keys.some((key) => initial[key] !== draft[key]);
	const available = current
		? current.scheduledUnits -
			ownUnits(
				lessons.filter((l) => l.id !== id),
				current.id,
			)
		: 0;
	const own = draft.course === "own";
	const statuses: Lesson["status"][] = own
		? ["confirmed", "cancelled"]
		: ["considering", "consulting", "confirmed", "cancelled"];
	function update(key: Key, value: string) {
		if (key === "course" && (value === "own" || value === "other")) {
			setDraft({
				...draft,
				course: value,
				status: value === "own" ? "confirmed" : "considering",
			});
		} else setDraft({ ...draft, [key]: value });
	}
	function field(
		key: Key,
		type = "text",
		options?: { value: string; label: string }[],
	) {
		const show = validate && invalid(key);
		const props = {
			id: key,
			value: draft[key],
			required: key !== "location",
			disabled: locked && key !== "location",
			"aria-invalid": show,
			"aria-describedby": show ? `${key}-error` : undefined,
		};
		return (
			<div className={c.field}>
				<label htmlFor={key}>{labels[key]}</label>
				{options ? (
					<select {...props} onChange={(e) => update(key, e.target.value)}>
						{key === "subjectId" && !current && (
							<option value={draft.subjectId}>科目を選択</option>
						)}
						{options.map(({ value, label }) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				) : (
					<input
						{...props}
						type={type}
						inputMode={key === "units" ? "numeric" : undefined}
						min={key === "date" ? "0001-01-01" : undefined}
						max={key === "date" ? "9999-12-31" : undefined}
						placeholder={
							key === "location"
								? "例：第2体育館"
								: key === "units"
									? "例：2"
									: undefined
						}
						onChange={(e) => update(key, e.target.value)}
					/>
				)}
				<div id={`${key}-error`} role="alert" className={s.error}>
					{show && errors[key]}
				</div>
			</div>
		);
	}
	return (
		<RecordDialog
			{...props}
			title={record ? "予定を編集" : "予定を追加"}
			dirty={dirty}
			action={
				result.data
					? { kind: record ? "editLesson" : "addLesson", value: result.data }
					: undefined
			}
			deletion={
				record
					? {
							action: { kind: "removeLesson", id },
							blocked: locked
								? "出欠が記録されています。場所の訂正以外は、出欠を未確認に戻してから行ってください。"
								: undefined,
							label: `${summary(props.base.data, record)} の予定を削除しますか？ この操作は取り消せません。`,
						}
					: undefined
			}
			submitLabel={record ? "変更を保存" : "予定を保存"}
			onInvalid={() => {
				setValidate(true);
				document.getElementById(keys.find(invalid) ?? "subjectId")?.focus();
			}}
			canResume={(latest) =>
				!record || !latest.data.records.some((r) => r.lessonId === id) || locked
			}
			conflictDescription={(latest) => {
				if (!record)
					return latest.data.subjects.length
						? "最新の科目と予定を確認してから追加できます。"
						: null;
				const saved = latest.data.lessons.find((item) => item.id === id);
				const recorded = latest.data.records.some((r) => r.lessonId === id);
				return saved
					? `保存済み　${summary(latest.data, saved)}${recorded ? " ／ 出欠記録あり" : ""}`
					: null;
			}}
		>
			<div className={c.form}>
				<div className={c.pair}>
					{field(
						"subjectId",
						"select",
						subjects.map((s) => ({ value: s.id, label: s.name })),
					)}
					{field("date", "date")}
				</div>
				<div className={c.pair}>
					<div className={c.times}>
						{field("start", "time")}
						{field("end", "time")}
					</div>
					{field("units")}
				</div>
				<div className={c.pair}>
					{field(
						"course",
						"select",
						Object.entries(courseNames).map(([value, label]) => ({
							value,
							label,
						})),
					)}
					{field(
						"status",
						"select",
						statuses.map((value) => ({
							value,
							label: statusName(value, draft.course),
						})),
					)}
				</div>
				{field("location")}
				<p className={c.note}>
					時刻は日本時間です。単位時間は学校の時間割に合わせて入力してください。
				</p>
				{!locked && own && current && (
					<p className={c.guide}>
						{draft.status === "cancelled"
							? "中止にしても科目の実施時間は変わりません。必要に応じて科目も編集してください。"
							: `自コースの実施は全${current.scheduledUnits}単位時間です。この予定には最大${available}単位時間を登録できます。`}
					</p>
				)}
				{!own && draft.status !== "confirmed" && (
					<p className={c.guide}>この予定は出席見込みに含めません。</p>
				)}
				{record && dirty && result.data && (
					<div className={c.diff}>
						<p>変更前　{summary(props.base.data, record)}</p>
						<p>変更後　{summary(props.base.data, result.data)}</p>
					</div>
				)}
			</div>
		</RecordDialog>
	);
}
