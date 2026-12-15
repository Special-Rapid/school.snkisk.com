import {
	BookOpen,
	ChevronRight,
	CircleAlert,
	Clock3,
	Plus,
	TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { buildProgress } from "../domain/calculation/progress";
import type { Lesson } from "../domain/lesson";
import type { Term } from "../domain/term";
import { dayLabel } from "./dates";
import h from "./home.module.css";
import { courseNames } from "./LessonRow";
import { ProgressBar, ProgressRow } from "./Progress";
import s from "./subject.module.css";

type Props = {
	data: Term;
	now: string;
	subject: (id?: string) => void;
	addLesson: (subjectId?: string) => void;
	lesson: (item: Lesson) => void;
	attendance: (item: Lesson) => void;
};
type Total = ReturnType<typeof buildProgress>;

function Overview({ total }: { total: Total }) {
	const hasUnknownLimits = total.unknownLimits > 0;
	const needsReview = total.unconfirmed + total.pending;
	return (
		<>
			<div className={h.stats}>
				<div className={h.stat}>
					<span>スクーリング出席実績</span>
					<strong>
						{total.attended} / {total.required}
					</strong>
					<span>単位時間</span>
					<ProgressBar actual={total.progress} required={total.required} />
				</div>
				<a href="#work" className={h.stat}>
					<span>提出まで残り（暫定）</span>
					<strong>
						{total.remaining}
						<small>枚</small>
					</strong>
					<span>
						必要 {total.assignments}枚 · 提出済み {total.submitted}枚
					</span>
					{hasUnknownLimits && (
						<span>上限未設定 {total.unknownLimits}科目</span>
					)}
					<ChevronRight size={18} />
				</a>
				<a href="#schedule/upcoming" className={h.stat}>
					<span>今後の確定授業</span>
					<strong>
						{total.upcoming.length}
						<small>件</small>
					</strong>
					<span>{total.future}単位時間</span>
					<ChevronRight size={18} />
				</a>
				<a href="#attendance" className={h.stat}>
					<span>出欠未確認</span>
					<strong className={needsReview ? h.warning : undefined}>
						{total.unconfirmed}
						<small>件</small>
					</strong>
					<span>
						{total.unknownUnits}単位時間
						{total.pending > 0 && ` · 認定待ち ${total.pending}件`}
					</span>
					<ChevronRight size={18} />
				</a>
			</div>
			<div className={h.totals}>
				<span>
					課題認定を反映した不足 <b>{total.afterRecognition}</b> 単位時間
				</span>
				<span>
					認定待ち <b>{total.unconfirmedWork}</b> 枚
				</span>
				{total.attended > total.progress && (
					<span>
						必要時間に算入 <b>{total.progress}</b> 単位時間
					</span>
				)}
				<span>
					実績からみた不足 <b>{total.gap}</b> 単位時間
				</span>
				<span>
					今後の確定授業に全出席後の不足 <b>{total.projectedGap}</b> 単位時間
				</span>
			</div>
			<details className={h.explainer}>
				<summary>合計と試算の内訳</summary>
				{total.rows.length > total.unknownLimits && (
					<p>
						{hasUnknownLimits ? "上限設定済みの科目では、" : ""}免除上限の合計は{" "}
						{total.knownLimit}{" "}
						単位時間です。上限まで認定されると、今後の確定授業のうち計{" "}
						{total.absenceMargin}{" "}
						単位時間まで欠席できる見込みです。科目別の内訳を確認してください。
					</p>
				)}
				<p>
					自コースの実施は全{total.scheduled}
					単位時間です。出席実績のうち必要時間に充てたのは{total.progress}
					単位時間です。余った分は別の科目に振り替えません。
				</p>
				<p>
					初期課題は{total.initial}
					枚です。暫定枚数は自コースの実施時間を基に、確定した欠席と別コースの出席を反映します。出欠未確認の
					{total.unknownUnits}単位時間と認定待ちの授業（計{total.pendingUnits}
					単位時間）は、実績や欠席に含めません。
				</p>
				{total.unknownLimits < total.rows.length && (
					<p>
						{hasUnknownLimits ? "上限を設定した科目だけで計算すると、" : ""}
						実績から見て課題で補えないのは{total.additionalNow}
						単位時間です。今後の確定授業に全て出席した場合は
						{total.additionalAfterPlanned}単位時間です。
					</p>
				)}
				{hasUnknownLimits && (
					<p>
						免除上限が未設定の科目は、必要な課題数の目安だけを合計に含めています。科目を編集すると上限を設定できます。
					</p>
				)}
				{total.provisionalExtra > 0 && (
					<p>
						自コースの実施時間を基にすると、暫定課題に加えて
						{total.provisionalExtra}単位時間の出席が必要です。
						{hasUnknownLimits && "上限を設定した科目での試算です。"}
					</p>
				)}
				<p>
					課題1枚で1単位時間を補えると仮定した試算です。提出だけでは不足は減りません。記録した認定分は「課題認定を反映した不足」にだけ反映します。
				</p>
			</details>
		</>
	);
}

type Alert = {
	key: string;
	name: string;
	reason: string;
	action: () => void;
	danger?: boolean;
};
function showProgress(id: string) {
	const panel = document.getElementById(`progress-${id}`);
	if (panel instanceof HTMLDetailsElement) {
		panel.open = true;
		panel.querySelector("summary")?.focus({ preventScroll: true });
		panel.scrollIntoView({ block: "start" });
	}
}

function Attention({
	total,
	attendance,
	subject,
}: { total: Total } & Pick<Props, "attendance" | "subject">) {
	const [expanded, setExpanded] = useState(false);
	const alerts: Alert[] = [];
	for (const row of total.rows) {
		const { name, id } = row.subject;
		const next = row.unconfirmed.at(-1) ?? row.pending.at(-1);
		if (next) {
			const pending = !row.unconfirmed.length;
			const count = row.unconfirmed.length + row.pending.length;
			alerts.push({
				key: `${id}-attendance`,
				name,
				reason: `${dayLabel(next.date, false)}の${next.units}単位時間分の${pending ? "認定時間" : "出欠"}を確認${count > 1 ? `（ほか${count - 1}件）` : ""}`,
				action: () => attendance(next),
			});
		}
	}
	for (const row of total.rows) {
		const { name, id, exemptionLimit } = row.subject;
		const extra = row.additionalAfterPlanned;
		if (extra !== null && extra > 0) {
			const unsettled =
				row.unconfirmed.length + row.pending.length + row.inProgress.length > 0;
			alerts.push({
				key: `${id}-risk`,
				name,
				danger: true,
				reason: [
					`確定予定と免除上限を含めても${extra}単位時間不足`,
					row.unscheduled > 0 &&
						`自コースの予定が${row.unscheduled}単位時間分未登録`,
					unsettled && "出欠や認定の未確定分は含みません",
				]
					.filter(Boolean)
					.join("。"),
				action: () => showProgress(id),
			});
		} else if (exemptionLimit === null && row.gap > 0) {
			alerts.push({
				key: `${id}-limit`,
				name,
				reason: "放送視聴の免除上限が未設定です",
				action: () => subject(id),
			});
		}
	}
	if (!alerts.length) return null;
	return (
		<section className={h.section}>
			<h2>確認が必要な項目</h2>
			{(expanded ? alerts : alerts.slice(0, 3)).map((alert) => (
				<button
					key={alert.key}
					type="button"
					className={h.alert}
					onClick={alert.action}
				>
					{alert.danger ? (
						<CircleAlert size={18} className={h.danger} />
					) : (
						<TriangleAlert size={18} className={h.warning} />
					)}
					<span>
						<strong>{alert.name}</strong>
						<small>{alert.reason}</small>
					</span>
					<ChevronRight size={18} />
				</button>
			))}
			{alerts.length > 3 && (
				<button
					type="button"
					className={h.more}
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					{expanded ? "折りたたむ" : `残り${alerts.length - 3}件を表示`}
				</button>
			)}
		</section>
	);
}

export function Home({
	data,
	now,
	subject,
	lesson,
	addLesson,
	attendance,
}: Props) {
	const total = buildProgress(data, now);
	const today = now.slice(0, 10);
	return (
		<div className={h.home}>
			<h1>学習状況</h1>
			{!data.subjects.length ? (
				<div className={s.empty}>
					<BookOpen size={30} />
					<h2>最初の科目を登録しましょう</h2>
					<p>必要時間と自コースの実施時間から、初期課題数を試算します。</p>
					<button
						type="button"
						className={`${s.save} ${h.primary}`}
						onClick={() => subject()}
					>
						<Plus size={18} />
						科目を追加
					</button>
				</div>
			) : (
				<>
					<p className={h.asOf}>{dayLabel(today, false)}時点の登録情報</p>
					<Overview total={total} />
					<div className={h.columns}>
						<Attention
							total={total}
							attendance={attendance}
							subject={subject}
						/>
						<section className={h.section}>
							<div className={h.heading}>
								<h2>科目別の進捗</h2>
								<a href="#subjects">
									科目一覧
									<ChevronRight size={16} />
								</a>
							</div>
							<div className={h.legend}>
								<span>出席実績</span>
								<span>今後の確定授業</span>
							</div>
							{total.rows.map((row) => (
								<ProgressRow
									key={row.subject.id}
									row={row}
									edit={() => subject(row.subject.id)}
									add={() => addLesson(row.subject.id)}
								/>
							))}
						</section>
					</div>
					<section className={h.section}>
						<div className={h.heading}>
							<h2>次のスクーリング</h2>
							<a href="#schedule/all">
								予定一覧
								<ChevronRight size={16} />
							</a>
						</div>
						{[...total.inProgress, ...total.upcoming.slice(0, 3)].map(
							(item) => (
								<button
									className={h.next}
									key={item.id}
									type="button"
									onClick={() => lesson(item)}
								>
									<time dateTime={item.date}>
										<span>{Number(item.date.slice(5, 7))}月</span>
										<strong>{Number(item.date.slice(8))}</strong>
									</time>
									<span>
										<strong>
											{data.subjects.find((s) => s.id === item.subjectId)?.name}
										</strong>
										<small>
											{item.date.slice(0, 4) !== today.slice(0, 4) &&
												`${item.date.slice(0, 4)}年 · `}
											{item.start}〜{item.end} · {courseNames[item.course]}
											{item.location && ` · ${item.location}`}
										</small>
										{total.inProgress.includes(item) && (
											<small className={h.warning}>
												<Clock3 size={14} />
												授業中
											</small>
										)}
									</span>
									<span>{item.units}単位時間</span>
								</button>
							),
						)}
						{!total.upcoming.length && !total.inProgress.length && (
							<p className={h.note}>今後の確定授業はありません。</p>
						)}
						<button
							type="button"
							className={`${s.save} ${h.primary}`}
							onClick={() => addLesson()}
						>
							<Plus size={18} />
							予定を追加
						</button>
					</section>
				</>
			)}
		</div>
	);
}
