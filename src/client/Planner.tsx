import { Copy, Mail, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { consultation, plan } from "../domain/calculation/plan";
import {
	buildProgress,
	type SubjectProgress,
} from "../domain/calculation/progress";
import { parseUnits } from "../domain/subject";
import type { Term } from "../domain/term";
import p from "./planning.module.css";
import s from "./subject.module.css";

function Letter({
	current,
	original,
	close,
}: {
	current?: string;
	original: string;
	close: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [text, setText] = useState(original);
	const [message, setMessage] = useState("");
	const stale = current !== original;
	useLayoutEffect(() => {
		const el = dialog.current;
		el?.showModal();
		return () => el?.close();
	}, []);
	function finish() {
		if (
			text === original ||
			window.confirm("編集した相談文を破棄して閉じますか？")
		)
			close();
	}
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			setMessage("相談文をコピーしました。");
		} catch {
			setMessage(
				"コピーできませんでした。本文を選択して手動でコピーしてください。",
			);
		}
	}
	return (
		<dialog
			className={s.compact}
			ref={dialog}
			aria-labelledby="letter-title"
			onCancel={(e) => {
				e.preventDefault();
				finish();
			}}
		>
			<div className={s.editorHeading}>
				<h2 id="letter-title">担任への相談文</h2>
				<button
					className={s.icon}
					type="button"
					aria-label="閉じる"
					onClick={finish}
				>
					<X size={20} />
				</button>
			</div>
			<p>本文を編集してコピーできます。保存や送信は行いません。</p>
			<textarea
				aria-label="相談文の本文"
				className={p.letter}
				rows={9}
				value={text}
				onChange={(e) => {
					setText(e.target.value);
					setMessage("");
				}}
			/>
			{stale ? (
				<p role="alert">
					試算が変わりました。閉じて最新の条件から作り直してください。
				</p>
			) : (
				<p role="status">{message}</p>
			)}
			<button
				type="button"
				className={s.save}
				disabled={!text.trim() || stale}
				onClick={copy}
			>
				<Copy size={17} />
				相談文をコピー
			</button>
		</dialog>
	);
}

const fields = [
	["target", "目標の課題数（学期合計）", "枚"],
	["missed", "今後の確定授業のうち欠席する時間", "単位時間"],
	["submissions", "これから提出する課題", "枚"],
	["extra", "予定にない別コースの追加出席", "単位時間"],
] as const;
function Scenario({ row }: { row: SubjectProgress }) {
	const [draft, setDraft] = useState({
		missed: "0",
		extra: "0",
		target: "0",
		submissions: "0",
	});
	const [letter, setLetter] = useState<string>();
	const { subject, attended, future } = row;
	const { result, issues } = plan(row, {
		submissions: parseUnits(draft.submissions),
		missed: parseUnits(draft.missed),
		extra: parseUnits(draft.extra),
		target: parseUnits(draft.target),
	});
	const current = result?.additional
		? consultation(subject.name, result.additional)
		: undefined;
	return (
		<>
			<p className={p.meta}>
				必要 {subject.requiredUnits} · 出席済み {attended} · 今後の確定授業{" "}
				{future} 単位時間
			</p>
			<div className={p.grid}>
				<section className={p.inputs}>
					<h2>出席の条件</h2>
					{fields.map(([key, label, unit]) => (
						<div key={key}>
							<label htmlFor={key}>{label}</label>
							<div className={s.control}>
								<input
									id={key}
									inputMode="numeric"
									aria-describedby={`${key}-hint`}
									aria-invalid={!!issues[key]}
									value={draft[key]}
									onChange={(e) =>
										setDraft({ ...draft, [key]: e.target.value })
									}
								/>
								<span>{unit}</span>
							</div>
							<p id={`${key}-hint`} className={issues[key] ? s.error : p.hint}>
								{issues[key] ??
									(key === "target"
										? subject.exemptionLimit === null
											? "免除上限が未設定のため、結果は目安です。"
											: `免除上限 ${subject.exemptionLimit}枚`
										: key === "missed"
											? `最大 ${future}単位時間`
											: key === "submissions"
												? "提出済みの枚数は含めません。"
												: "確定済みの別コース授業は含めません。")}
							</p>
						</div>
					))}
				</section>
				<section className={p.result}>
					<h2>目標までに必要な追加出席</h2>
					<div aria-live="polite" aria-atomic="true">
						{result ? (
							<p className={p.number}>
								<b>{result.additional}</b> 単位時間
							</p>
						) : (
							<p>入力内容を確認してください。</p>
						)}
					</div>
					{result && (
						<>
							<p>
								この条件での出席見込みは {result.expected}{" "}
								単位時間です。必要な課題は {result.credit}{" "}
								枚で、提出予定分を引くと残り {result.currentRemaining} 枚です。
							</p>
							<p>
								目標まで追加出席すると、提出予定分を除いて残り{" "}
								{result.remaining} 枚です。提出済み {row.submitted}{" "}
								枚のうち、認定済みは {row.recognized} 枚です。
							</p>
							{result.minimum !== null ? (
								<p>
									免除上限まで使う場合は、あと {result.minimum}{" "}
									単位時間の出席が必要です。
								</p>
							) : (
								<p>免除上限は科目画面で設定できます。</p>
							)}
							{current && (
								<button
									type="button"
									className={s.save}
									onClick={() => setLetter(current)}
								>
									<Mail size={18} />
									担任への相談文を作る
								</button>
							)}
						</>
					)}
				</section>
			</div>
			<p className={p.meta}>
				課題1枚が1単位時間として認定されると仮定した試算です。未確認の出欠と認定待ちの授業は出席に数えません。予定・出欠・課題の記録は変わりません。
			</p>
			{letter && (
				<Letter
					current={current}
					original={letter}
					close={() => setLetter(undefined)}
				/>
			)}
		</>
	);
}
export function Planner({ data, now }: { data: Term; now: string }) {
	const [id, select] = useState("");
	const { rows } = buildProgress(data, now);
	const row = rows.find((r) => r.subject.id === id) ?? rows[0];
	return (
		<div className={p.plan}>
			<h1>出席シミュレーター</h1>
			{row ? (
				<>
					<label htmlFor="planning-subject">科目</label>
					<select
						id="planning-subject"
						value={row.subject.id}
						onChange={(e) => select(e.target.value)}
					>
						{rows.map(({ subject }) => (
							<option key={subject.id} value={subject.id}>
								{subject.name}
							</option>
						))}
					</select>
					<Scenario key={row.subject.id} row={row} />
				</>
			) : (
				<div className={s.empty}>
					科目を登録すると、目標の課題数から必要な出席時間を逆算できます。
					<a href="#subjects">履修科目を開く</a>
				</div>
			)}
		</div>
	);
}
