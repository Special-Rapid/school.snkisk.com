import { BookOpen, CalendarPlus, ChevronDown } from "lucide-react";
import type { SubjectProgress } from "../domain/calculation/progress";
import h from "./home.module.css";

export function ProgressBar({
	actual,
	planned = 0,
	required,
}: {
	actual: number;
	planned?: number;
	required: number;
}) {
	const width = (value: number) =>
		required ? `${(value / required) * 100}%` : "0%";
	return (
		<div aria-hidden="true" className={h.track}>
			<span style={{ width: width(actual) }} />
			<span style={{ width: width(planned) }} />
		</div>
	);
}

type Props = { row: SubjectProgress; edit: () => void; add: () => void };
export function ProgressRow({ row, edit, add }: Props) {
	const { subject } = row;
	const details = [
		["必要時間", subject.requiredUnits],
		["自コースの実施時間", subject.scheduledUnits],
		["うち予定に未登録", row.unscheduled],
		["出席実績", row.attended],
		["うち別コース", row.other],
		["自コースの欠席分", row.missed],
		["出欠未確認", row.unknownUnits],
		["一部出席の認定待ち", row.pendingUnits],
		["実績からみた不足", row.gap],
		["今後の確定授業", row.future],
		["確定授業に全出席後の不足", row.projectedGap],
		["放送視聴の免除上限", subject.exemptionLimit, "未設定"],
		["課題で補えない分（現在）", row.additionalNow],
		["課題で補えない分（全出席後）", row.additionalAfterPlanned],
		["上限まで免除された場合の欠席可能時間", row.absenceMargin],
	] as const;
	return (
		<details id={`progress-${subject.id}`} className={h.subject}>
			<summary>
				<span className={h.subjectTitle}>
					<strong>{subject.name}</strong>
					<span>
						{row.attended} / {subject.requiredUnits} 単位時間
					</span>
					<ChevronDown size={18} />
				</span>
				<ProgressBar
					actual={row.progress}
					planned={row.plannedProgress}
					required={subject.requiredUnits}
				/>
				<span className={h.caption}>
					<span>
						暫定課題 {row.assignments}枚 · 未提出 {row.remaining}枚
					</span>
					<span>今後の確定授業 {row.future}単位時間</span>
				</span>
				{row.provisionalExtra !== null && row.provisionalExtra > 0 && (
					<span className={h.danger}>
						自コースの実施分を含めても、追加出席が{row.provisionalExtra}
						単位時間必要です。
					</span>
				)}
			</summary>
			<div className={h.breakdown}>
				<dl>
					{details.map(([label, value, fallback]) => (
						<div key={label}>
							<dt>{label}</dt>
							<dd>
								{value === null ? (fallback ?? "算出保留") : `${value}単位時間`}
							</dd>
						</div>
					))}
				</dl>
				<p>
					初期課題 {row.initial}枚 → 暫定 {row.assignments}枚 · 提出{" "}
					{row.submitted}枚 · 認定 {row.recognized}枚
				</p>
				<p>
					自コースで欠席が確定した分を加え、別コースの出席分を引いて試算します。
					{subject.exemptionLimit === null
						? "免除上限が未設定のため、全て課題で補えるかは未確定です。"
						: `課題で補えるのは最大${subject.exemptionLimit}枚分です。`}
				</p>
				<div className={h.rowActions}>
					<button type="button" onClick={edit}>
						<BookOpen size={16} />
						科目を編集
					</button>
					<button type="button" onClick={add}>
						<CalendarPlus size={16} />
						予定を追加
					</button>
				</div>
			</div>
		</details>
	);
}
