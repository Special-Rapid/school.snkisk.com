import { useEffect, useRef, useState } from "react";
import {
	type Candidate,
	fileTypes,
	maxBytes,
	results,
	upload,
} from "../domain/document";
import { blank, enrolled, type Row, review, row } from "../domain/review";
import { type Entry, termLabel } from "../domain/term";
import s from "./import.module.css";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import { request } from "./storage";

function importMessage(reason: unknown, seconds: unknown) {
	switch (reason) {
		case "budget":
			return "今月のAI読み取り予算の残りが不足しています。手入力で登録できます。";
		case "cooldown": {
			const minutes =
				typeof seconds === "number" ? Math.max(1, Math.ceil(seconds / 60)) : 10;
			return (
				"AI読み取りの受付を一時停止しています。約" +
				(minutes >= 60 ? `${Math.ceil(minutes / 60)}時間` : `${minutes}分`) +
				"後にもう一度お試しください。手入力もできます。"
			);
		}
		case "rate":
			return "操作が続いたため、1分ほど待ってからお試しください。";
		case "duplicate":
			return "同じ送信をすでに受け付けました。重複して読み取りませんでした。";
		case "quota":
			return "OpenAI側の利用枠が不足しています。管理者の確認が必要です。手入力で登録できます。";
		case "configuration":
			return "AIの接続設定を確認する必要があります。管理者にお知らせください。";
		case "provider_rate":
			return "OpenAI側で受付を制限しています。時間をおいてお試しください。";
		case "invalid_input":
			return "書類を読み取れませんでした。ファイル形式や文章の長さを確認してください。";
		case "candidates":
			return "候補を取り出せませんでした。内容を短くしてお試しください。";
		default:
			return "AI読み取りを完了できませんでした。しばらく待つか、手入力で登録してください。";
	}
}
function encode(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = reject;
		reader.onload = () => resolve(String(reader.result).split(",")[1]);
		reader.readAsDataURL(file);
	});
}
const labels = {
	name: "科目名",
	credits: "単位数",
	required: "必要時間",
	scheduled: "自コース実施時間",
	limit: "免除上限",
	date: "日付（YYYY-MM-DD）",
	start: "開始（HH:MM）",
	end: "終了（HH:MM）",
	units: "単位時間",
	location: "場所",
};
const subjectKeys = ["credits", "required", "scheduled", "limit"] as const;
const lessonKeys = ["date", "start", "end", "units", "location"] as const;
export function ImportEditor(props: EditorProps) {
	const { base } = props;
	const [available, setAvailable] = useState(false);
	const [rows, setRows] = useState<Row[]>([]);
	const [original, setOriginal] = useState("");
	const [text, setText] = useState("");
	const [file, setFile] = useState<File>();
	const [consent, agree] = useState(false);
	const [busy, setBusy] = useState(false);
	const [message, report] = useState("");
	const notice = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (message) notice.current?.scrollIntoView({ block: "nearest" });
	}, [message]);
	const fileInput = useRef<HTMLInputElement>(null);
	useEffect(() => {
		request(base.id, {}, "/api/import")
			.then(async (res) => {
				if (res.ok && (await res.json()).available === true) setAvailable(true);
			})
			.catch(() => {});
	}, [base.id]);
	async function read() {
		if (busy || !consent || rows.length) return;
		setBusy(true);
		report("");
		agree(false);
		try {
			if (file && file.size > maxBytes) {
				report("3 MB以下のファイルを選んでください。");
				return;
			}
			const payload = upload.safeParse({
				id: crypto.randomUUID(),
				consent: true,
				analyticsNotice: true,
				source: file
					? { type: file.type, data: await encode(file) }
					: { type: "text", text },
			});
			if (!payload.success) {
				report("ファイル形式か文章の内容を確認してください。");
				return;
			}
			const res = await request(
				base.id,
				{ method: "POST", body: JSON.stringify(payload.data) },
				"/api/import",
			);
			if (!res.ok) {
				const failure = await res.json().catch(() => null);
				report(importMessage(failure?.reason, failure?.seconds));
				return;
			}
			const { items } = results.parse(await res.json());
			if (!items.length) {
				report("候補がありません。書類を確認してください。");
				return;
			}
			setOriginal(file ? "" : text);
			setRows(items.map(row));
			setFile(undefined);
			setText("");
			if (fileInput.current) fileInput.current.value = "";
		} catch {
			report(
				"読み取れませんでした。書類を短くするか、手入力で登録してください。",
			);
		} finally {
			setBusy(false);
		}
	}
	const entries: Entry[] = [];
	for (const r of rows)
		if (r.selected) {
			const { entry } = review(base.data, r);
			if (entry) entries.push(entry);
		}
	return (
		<RecordDialog
			{...props}
			title={`${termLabel(base.id)}の取り込み`}
			dirty={!!(rows.length || text || file)}
			action={!busy && entries.length ? { kind: "import", entries } : undefined}
			onInvalid={() =>
				report(
					busy
						? "読み取り中です。"
						: "内容を確認して、登録する行にチェックを入れてください。",
				)
			}
			submitLabel={`${entries.length}件を登録`}
			onRefresh={(latest) => {
				props.onRefresh(latest);
				setRows((items) =>
					items.map((item) => ({ ...item, target: "", selected: false })),
				);
				report(
					"最新の内容を読み込みました。変更する予定と登録対象を選び直してください。",
				);
			}}
			conflictDescription={() =>
				"学期データが更新されました。最新の内容で確認し直してください。"
			}
		>
			<div className={s.stack}>
				{!rows.length &&
					(available ? (
						<fieldset disabled={busy} className={s.stack}>
							<label>
								学校の書類（PDF・PNG・JPEG、3 MBまで）
								<input
									ref={fileInput}
									type="file"
									accept={fileTypes.join(",")}
									disabled={!!text}
									onChange={(e) => {
										setFile(e.target.files?.[0]);
										agree(false);
									}}
								/>
							</label>
							<label>
								または文章を貼り付け（16,000文字まで）
								<textarea
									rows={4}
									maxLength={16000}
									value={text}
									disabled={!!file}
									onChange={(e) => {
										setText(e.target.value);
										agree(false);
									}}
								/>
							</label>
							<p>
								氏名・学籍番号などを消し、送信できる書類だけを選んでください。原本はこのアプリには保存しません。OpenAI側では不正利用対策のために保存される場合があります。
							</p>
							<p>
								読み取り精度の分析のため、候補の種類・学習に関する数値・空欄の有無だけを30日間保存します。管理者だけが確認でき、科目名・場所・原文は含みません。
							</p>
							<label className={s.check}>
								<input
									type="checkbox"
									checked={consent}
									onChange={(e) => agree(e.target.checked)}
								/>
								選んだファイルまたは入力した文章をOpenAIに送信することに同意します
							</label>
							<button
								type="button"
								disabled={!consent || (!file && !text.trim())}
								onClick={read}
							>
								{busy ? "読み取り中…" : "送信して候補を確認"}
							</button>
							<div ref={notice} role="status">
								{message}
							</div>
						</fieldset>
					) : (
						<p>
							現在、AI読み取りは使えません。書類を見ながら科目や予定をまとめて入力できます。
						</p>
					))}
				<p>
					原本と照合して、登録する行を選んでください。予定は登録済みの履修科目だけが対象です。
				</p>
				{original && (
					<details>
						<summary>入力した文章と照合する</summary>
						<p className={s.original}>{original}</p>
					</details>
				)}
				{rows.map((r, index) => {
					const { entry, note } = review(base.data, r);
					const patch = (values: Partial<Candidate & { target: string }>) => {
						report("");
						setRows(
							rows.map((item) =>
								item === r ? { ...r, ...values, selected: false } : item,
							),
						);
					};
					const subject = enrolled(base.data, r.name);
					const keys: (keyof typeof labels)[] = [
						"name",
						...(r.kind === "subject"
							? subjectKeys
							: r.kind === "cancel"
								? []
								: lessonKeys),
					];
					return (
						<fieldset key={r.id} className={s.card}>
							<legend>候補 {index + 1}</legend>
							<div className={s.grid}>
								<label>
									種類
									<select
										value={r.kind}
										onChange={(e) =>
											patch({
												kind: e.target.value as Candidate["kind"],
												target: "",
											})
										}
									>
										<option value="subject">履修科目</option>
										<option value="lesson">予定の追加</option>
										<option value="change">予定の変更</option>
										<option value="cancel">中止</option>
									</select>
								</label>
								{keys.map((k) => (
									<label key={k}>
										{labels[k]}
										<input
											maxLength={100}
											value={r[k]}
											onChange={(e) =>
												patch(
													k === "name"
														? { name: e.target.value, target: "" }
														: { [k]: e.target.value },
												)
											}
										/>
									</label>
								))}
								{(r.kind === "lesson" || r.kind === "change") && (
									<label>
										コース
										<select
											value={r.course}
											onChange={(e) =>
												patch({ course: e.target.value as Candidate["course"] })
											}
										>
											<option value="">選択してください</option>
											<option value="own">自コース</option>
											<option value="other">別コース</option>
										</select>
									</label>
								)}
							</div>
							{r.kind === "cancel" && (
								<p>
									書類の記載　{r.date} {r.start} {r.end} {r.location}
								</p>
							)}
							{(r.kind === "change" || r.kind === "cancel") && (
								<label>
									変更前の予定
									<select
										value={r.target}
										onChange={(e) => patch({ target: e.target.value })}
									>
										<option value="">選択してください</option>
										{base.data.lessons
											.filter((l) => l.subjectId === subject?.id)
											.map((l) => (
												<option key={l.id} value={l.id}>
													{l.date} {l.start}〜{l.end}{" "}
													{l.course === "own" ? "自" : "別"}コース {l.units}時間{" "}
													{l.location}
												</option>
											))}
									</select>
								</label>
							)}
							{r.kind === "subject" &&
								(!r.required.trim() || !r.scheduled.trim()) && (
									<p>
										登録には
										{[
											!r.required.trim() && "必要時間",
											!r.scheduled.trim() && "自コース実施時間",
										]
											.filter(Boolean)
											.join("と")}
										の入力が必要です。
									</p>
								)}
							{r.kind === "subject" && !r.credits.trim() && (
								<p>単位数は未入力です。原本に記載があれば入力してください。</p>
							)}
							<p>{note}</p>
							<div className={s.tools}>
								<label className={s.check}>
									<input
										type="checkbox"
										disabled={!entry}
										checked={r.selected}
										onChange={(e) => {
											report("");
											setRows(
												rows.map((item) =>
													item === r
														? { ...r, selected: e.target.checked }
														: item,
												),
											);
										}}
									/>
									確認して登録対象にする
								</label>
								<button
									type="button"
									onClick={() => {
										if (rows.length === 1) setOriginal("");
										setRows(rows.filter((item) => item !== r));
									}}
								>
									候補から外す
								</button>
							</div>
						</fieldset>
					);
				})}
				<button
					type="button"
					disabled={busy || rows.length >= 20}
					onClick={() => {
						report("");
						setRows([...rows, blank()]);
					}}
				>
					手入力の行を追加（{rows.length}/20）
				</button>
				{(rows.length > 0 || !available) && (
					<div ref={notice} role="status">
						{message}
					</div>
				)}
			</div>
		</RecordDialog>
	);
}
