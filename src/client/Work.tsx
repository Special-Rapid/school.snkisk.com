import { ChevronRight, NotebookPen } from "lucide-react";
import { useState } from "react";
import { buildProgress } from "../domain/calculation/progress";
import { parseUnits } from "../domain/subject";
import { type Coursework, coursework, noWork, type Term } from "../domain/term";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import s from "./subject.module.css";
import w from "./work.module.css";

function saved(data: Term, id: string) {
	return data.work.find((item) => item.subjectId === id)?.counts ?? noWork;
}
function summary(value: Coursework) {
	return `完了 ${value.completed}枚 · 提出 ${value.submitted}枚 · 認定 ${value.recognized}枚`;
}
export function WorkList({
	data,
	now,
	edit,
}: {
	data: Term;
	now: string;
	edit: (id: string) => void;
}) {
	const total = buildProgress(data, now);
	return (
		<div className={w.work}>
			<div className={s.title}>
				<h1>放送視聴課題</h1>
			</div>
			{!total.rows.length ? (
				<div className={s.empty}>
					<NotebookPen size={34} />
					<h2>科目を登録すると課題数がわかります</h2>
					<a href="#subjects">履修科目を開く</a>
				</div>
			) : (
				<>
					<div className={w.overview}>
						<div>
							提出まで残り（暫定）<strong>{total.remaining} 枚</strong>
						</div>
						<div>
							認定待ち<strong>{total.unconfirmedWork} 枚</strong>
						</div>
						<div>
							認定済み<strong>{total.recognized} 枚</strong>
						</div>
					</div>
					<p>
						科目を選んで、これまでの枚数を記録します。提出しただけでは、スクーリングの不足時間は減りません。
					</p>
					{total.rows.map((r) => (
						<section key={r.subject.id} className={w.card}>
							<button type="button" onClick={() => edit(r.subject.id)}>
								<span className={w.topic}>{r.subject.name}</span>
								<strong>残り {r.remaining}枚</strong>
								<ChevronRight size={18} />
							</button>
							<div className={w.details}>
								<p>
									初期 {r.initial}枚 → 暫定 {r.assignments}枚
								</p>
								<p>{summary(r)}</p>
								<p>
									今後の確定授業に全出席した場合の必要枚数は {r.forecast}
									枚です。
								</p>
								{r.subject.exemptionLimit === null && (
									<p className={w.alert}>
										免除上限が未設定です。必要枚数は目安です。
									</p>
								)}
								{r.provisionalExtra !== null && r.provisionalExtra > 0 && (
									<p className={w.alert}>
										暫定課題のほかに、追加出席が {r.provisionalExtra}
										単位時間必要です。
									</p>
								)}
								{r.recognizedUnits < r.recognized && (
									<p>
										必要時間と免除上限の範囲で {r.recognizedUnits}
										枚分を反映しました。
									</p>
								)}
								<p>出席実績と認定分を引いた不足 {r.afterRecognition}単位時間</p>
							</div>
						</section>
					))}
					<p>
						課題1枚を1単位時間として試算します。暫定枚数には自コースの実施時間と確定した出欠を使います。未確認の出欠や認定待ちの時間は実績に含みません。
					</p>
				</>
			)}
		</div>
	);
}
const labels = {
	completed: "完了した枚数",
	submitted: "うち提出した枚数",
	recognized: "うち学校が認定した枚数",
};
const keys = Object.keys(labels) as (keyof Coursework)[];
export function WorkEditor({ id, ...props }: EditorProps & { id: string }) {
	const original = saved(props.base.data, id);
	const subject = props.base.data.subjects.find((s) => s.id === id);
	const [form, setForm] = useState(() => ({
		completed: String(original.completed),
		submitted: String(original.submitted),
		recognized: String(original.recognized),
	}));
	const [validate, setValidate] = useState(false);
	const counts = {
		completed: parseUnits(form.completed),
		submitted: parseUnits(form.submitted),
		recognized: parseUnits(form.recognized),
	};
	const parsed = coursework.safeParse(counts);
	function problem(key: keyof Coursework) {
		if (!Number.isSafeInteger(counts[key]))
			return "0以上の整数を入力してください。";
		if (key === "submitted" && counts.submitted > counts.completed)
			return "完了した枚数以下にしてください。";
		if (key === "recognized" && counts.recognized > counts.submitted)
			return "提出した枚数以下にしてください。";
	}
	return (
		<RecordDialog
			{...props}
			title="課題を記録"
			compact
			dirty={keys.some((k) => original[k] !== counts[k])}
			disableUnchanged
			submitLabel="課題を保存"
			action={
				parsed.success ? { kind: "setWork", id, value: parsed.data } : undefined
			}
			onInvalid={() => {
				setValidate(true);
				document.getElementById(keys.find(problem) ?? "completed")?.focus();
			}}
			conflictDescription={(latest) => {
				const current = latest.data.subjects.find((s) => s.id === id);
				return current
					? `${current.name}の保存済みの記録　${summary(saved(latest.data, id))}`
					: null;
			}}
		>
			<h3>{subject?.name}</h3>
			<p>学期の累計を入力してください。必要枚数が減っても記録は残ります。</p>
			{keys.map((k) => (
				<div key={k} className={s.field}>
					<label htmlFor={k}>{labels[k]}</label>
					<div className={s.control}>
						<input
							id={k}
							inputMode="numeric"
							value={form[k]}
							onChange={(e) => setForm({ ...form, [k]: e.target.value })}
							aria-invalid={validate && !!problem(k)}
							aria-describedby={`${k}-error`}
						/>
						<span>枚</span>
					</div>
					<div id={`${k}-error`} role="alert" className={s.error}>
						{validate && problem(k)}
					</div>
				</div>
			))}
			{keys.some((k) => counts[k] < original[k]) && (
				<p className={w.alert}>
					保存すると、以前の記録（{summary(original)}）が減ります。
				</p>
			)}
		</RecordDialog>
	);
}
