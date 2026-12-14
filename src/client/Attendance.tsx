import { ClipboardCheck } from "lucide-react";
import { useState } from "react";
import {
	type Attendance,
	canCorrectLocation,
	earned,
	timing,
} from "../domain/attendance";
import { byTime, type Lesson } from "../domain/lesson";
import { parseUnits, units } from "../domain/subject";
import type { Term } from "../domain/term";
import a from "./attendance.module.css";
import { dayLabel } from "./dates";
import { courseNames, describe, LessonRow } from "./LessonRow";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import c from "./schedule.module.css";
import s from "./subject.module.css";

const labels = {
	present: "出席",
	absent: "欠席",
	partial: "一部出席",
	unknown: "未確認",
};
type Status = keyof typeof labels;
const options = Object.keys(labels) as Status[];

function valueLabel(value?: Attendance) {
	if (value?.status !== "partial") return labels[value?.status ?? "unknown"];
	return value.creditedUnits === null
		? "一部出席 · 認定待ち"
		: `一部出席 · ${value.creditedUnits}単位時間`;
}
function subjectName(data: Term, item: Lesson) {
	return data.subjects.find((s) => s.id === item.subjectId)?.name ?? "";
}

export function AttendanceList({
	data,
	now,
	edit,
}: {
	data: Term;
	now: string;
	edit: (item: Lesson) => void;
}) {
	const [filter, setFilter] = useState("");
	const subject = data.subjects.some((x) => x.id === filter) ? filter : "";
	const marks = new Map(data.records.map((r) => [r.lessonId, r.value]));
	const lessons = data.lessons
		.filter(
			(l) =>
				(!subject || l.subjectId === subject) && timing(l, now) === "ended",
		)
		.sort((a, b) => byTime(b, a));
	const groups = [
		{ label: "未確認", items: lessons.filter((l) => !marks.has(l.id)) },
		{
			label: "認定待ち",
			items: lessons.filter(
				(l) => marks.has(l.id) && earned(l, marks.get(l.id)) === null,
			),
		},
		{
			label: "記録済み",
			items: lessons.filter((l) => earned(l, marks.get(l.id)) !== null),
		},
	];
	return (
		<>
			<div className={s.title}>
				<h1>出欠管理</h1>
				{data.subjects.length > 0 && (
					<select
						aria-label="表示する科目"
						className={a.filter}
						value={subject}
						onChange={(e) => setFilter(e.target.value)}
					>
						<option value="">すべての科目</option>
						{data.subjects.map((x) => (
							<option key={x.id} value={x.id}>
								{x.name}
							</option>
						))}
					</select>
				)}
			</div>
			{!lessons.length ? (
				<div className={s.empty}>
					<ClipboardCheck size={28} />
					<h2>出欠を記録できる授業はありません</h2>
					<p>受講が確定した授業は、終了時刻を過ぎるとここに表示されます。</p>
					<a href="#schedule" className={a.link}>
						予定を確認する
					</a>
				</div>
			) : (
				<div className={c.list}>
					{groups.map(
						({ label, items }) =>
							items.length > 0 && (
								<section key={label} className={a.group}>
									<h2>
										{label}
										<small>{items.length}件</small>
									</h2>
									<div className={s.panel}>
										{items.map((item) => {
											const mark = marks.get(item.id);
											return (
												<LessonRow
													key={item.id}
													item={item}
													name={subjectName(data, item)}
													outcome={{
														status: mark?.status ?? "unknown",
														label: valueLabel(mark),
													}}
													onClick={() => edit(item)}
												/>
											);
										})}
									</div>
								</section>
							),
					)}
				</div>
			)}
		</>
	);
}

type Props = EditorProps & { item: Lesson };
export function AttendanceEditor({ item, ...props }: Props) {
	const data = props.base.data;
	const record = data.records.find((r) => r.lessonId === item.id)?.value;
	const initial = record?.status ?? "unknown";
	const originalUnits =
		record?.status === "partial" ? String(record.creditedUnits ?? "") : "";
	const [status, setStatus] = useState<Status>(initial);
	const [credit, setCredit] = useState(originalUnits);
	const [validate, setValidate] = useState(false);
	const partial = status === "partial";
	const count = credit.trim() ? parseUnits(credit) : null;
	const valid =
		!partial ||
		count === null ||
		(units.safeParse(count).success && count <= item.units);
	const value: Attendance | null = partial
		? { status: "partial", creditedUnits: count }
		: status === "unknown"
			? null
			: { status };
	const dirty = status !== initial || (partial && originalUnits !== credit);
	return (
		<RecordDialog
			{...props}
			compact
			title={record ? "出欠を訂正" : "出欠を記録"}
			dirty={dirty}
			action={valid ? { kind: "setAttendance", id: item.id, value } : undefined}
			onInvalid={() => {
				setValidate(true);
				document.getElementById("creditedUnits")?.focus();
			}}
			submitLabel={
				record && status === "unknown" ? "未確認に戻す" : "出欠を保存"
			}
			disableUnchanged
			conflictDescription={(latest) => {
				const current = latest.data.lessons.find((l) => l.id === item.id);
				if (!current) return null;
				const mark = latest.data.records.find(
					(r) => r.lessonId === item.id,
				)?.value;
				return `保存済み　${describe(current, subjectName(latest.data, current))} ／ ${valueLabel(mark)}`;
			}}
			canResume={(latest) =>
				latest.data.lessons.some(
					(l) => l.id === item.id && canCorrectLocation(item, l),
				)
			}
		>
			<div className={a.details}>
				<h3>{subjectName(data, item)}</h3>
				<p>
					{dayLabel(item.date)} {item.start}〜{item.end}
				</p>
				<p>
					{item.units}単位時間 · {courseNames[item.course]}
					{item.location && ` · ${item.location}`}
				</p>
			</div>
			<fieldset className={a.choice}>
				<legend>出欠状況</legend>
				<div>
					{options.map((key) => (
						<label className={a.option} key={key}>
							<input
								type="radio"
								name="attendance"
								value={key}
								checked={key === status}
								onChange={() => {
									setStatus(key);
									setValidate(false);
								}}
							/>
							{labels[key]}
						</label>
					))}
				</div>
			</fieldset>
			{partial && (
				<div className={a.credit}>
					<label htmlFor="creditedUnits">認定時間（単位時間）</label>
					<input
						id="creditedUnits"
						inputMode="numeric"
						value={credit}
						placeholder="認定待ち"
						aria-invalid={!valid && validate}
						aria-describedby="credit-guide credit-error"
						onChange={(e) => {
							setCredit(e.target.value);
							setValidate(true);
						}}
					/>
					<div id="credit-error" role="alert" className={s.error}>
						{!valid && validate && `0〜${item.units}の整数で入力してください。`}
					</div>
					<p id="credit-guide">
						認定待ちなら空欄のまま保存できます。0を入力すると認定時間は0で確定します。
					</p>
				</div>
			)}
			{status === "unknown" && record && (
				<p className={s.feedback}>
					保存すると以前の出欠と認定時間が消え、予定を変更・削除できるようになります。
				</p>
			)}
			{status === "unknown" && !record && (
				<p className={a.hint}>出欠がわかるまで、出席にも欠席にも数えません。</p>
			)}
		</RecordDialog>
	);
}
