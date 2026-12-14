import { BookOpen, CalendarDays, Check, Monitor, Save } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initialAssignments } from "../domain/calculation/initialAssignments";
import { type Subject, subject } from "../domain/subject";
import { readSubject, sameData, saveSubject } from "./storage";
import s from "./subject.module.css";

const labels = {
	name: "科目名",
	requiredUnits: "必要スクーリング時間",
	scheduledUnits: "自コースの実施時間",
};
type Key = keyof typeof labels;
const keys = Object.keys(labels) as Key[];
function values(record: Subject | null) {
	return {
		name: record?.name ?? "",
		requiredUnits: String(record?.requiredUnits ?? ""),
		scheduledUnits: String(record?.scheduledUnits ?? ""),
	};
}
function parseUnits(raw: string) {
	const text = raw.trim().normalize("NFKC");
	return /^\d+$/.test(text) ? Number(text) : NaN;
}
function App() {
	const [draft, setDraft] = useState(values(null));
	const [saved, setSaved] = useState<Subject | null>(null);
	const [busy, setBusy] = useState<"load" | "save" | null>("load");
	const [error, setError] = useState("");
	const [conflict, setConflict] = useState<Subject | null>(null);
	const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
	const [loaded, setLoaded] = useState(false);
	const [uncertain, setUncertain] = useState(false);
	const lock = useRef(false);
	const accept = useCallback((value: Subject | null) => {
		setUncertain(false);
		setSaved(value);
		setDraft(values(value));
		setTouched({});
		setConflict(null);
		setError("");
		setLoaded(true);
	}, []);
	useEffect(() => {
		readSubject()
			.then(accept)
			.catch(() =>
				setError("読み込めませんでした。ローカルサーバーを確認してください。"),
			)
			.finally(() => setBusy(null));
	}, [accept]);
	const result = subject.safeParse({
		name: draft.name,
		requiredUnits: parseUnits(draft.requiredUnits),
		scheduledUnits: parseUnits(draft.scheduledUnits),
		version: saved?.version ?? 0,
	});
	const data = result.data;
	const invalid = (key: Key) =>
		result.error?.issues.some((i) => i.path[0] === key);
	const pristine = keys.every((k) => draft[k] === values(saved)[k]);
	const status =
		busy === "load"
			? "読み込み中…"
			: busy === "save"
				? "保存中…"
				: uncertain
					? "保存結果未確認"
					: conflict
						? "変更が競合しています"
						: !loaded
							? "読み込み失敗"
							: !pristine
								? "未保存"
								: saved
									? "保存済み"
									: "未登録";
	async function reconcile() {
		if (lock.current) return;
		lock.current = true;
		setBusy("load");
		try {
			const latest = await readSubject();
			if (latest && data && sameData(latest, data)) accept(latest);
			else if (latest && latest.version !== saved?.version) setConflict(latest);
			else setSaved(latest);
			setUncertain(false);
			setError("");
		} catch {
			setError("保存結果を確認できません。接続を確認して再度お試しください。");
		} finally {
			lock.current = false;
			setBusy(null);
		}
	}
	async function submit() {
		if (uncertain) return reconcile();
		if (lock.current || busy || !loaded || conflict || (pristine && saved))
			return;
		if (!data) {
			setTouched({ name: true, requiredUnits: true, scheduledUnits: true });
			document.getElementById(keys.find(invalid) ?? "name")?.focus();
			return;
		}
		lock.current = true;
		setBusy("save");
		setError("");
		try {
			const outcome = await saveSubject(data);
			if (outcome.state === "saved") accept(outcome.value);
			else if (outcome.state === "conflict") setConflict(outcome.value);
			else
				setError(
					"保存できませんでした。入力内容を確認して再度保存してください。",
				);
		} catch {
			setUncertain(true);
			setError("保存結果を確認できません。接続を確認して再度お試しください。");
		} finally {
			lock.current = false;
			setBusy(null);
		}
	}
	return (
		<>
			<header>
				<div className={s.bar}>
					<img src="/mark.svg" width="40" height="40" alt="" />
					<strong>Schooling Manager</strong>
					<span>
						<CalendarDays size={17} />
						2026年度 後期
					</span>
				</div>
			</header>
			<main>
				<div className={s.title}>
					<h1>履修科目</h1>
					<span role="status">
						{pristine && saved && !busy && !conflict && !uncertain && (
							<Check size={17} />
						)}
						{status}
					</span>
				</div>
				<form
					noValidate
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
				>
					<section className={s.inputs}>
						<h2>
							<BookOpen size={21} />
							科目情報
						</h2>
						{keys.map((key, i) => {
							const show = Boolean(touched[key] && invalid(key));
							return (
								<div key={key} className={s.field}>
									<label htmlFor={key}>{labels[key]}</label>
									<div className={s.control}>
										<input
											id={key}
											value={draft[key]}
											required
											disabled={!!busy || !loaded}
											placeholder={["例：体育B", "例：10", "例：7"][i]}
											inputMode={i ? "numeric" : "text"}
											aria-invalid={show}
											aria-describedby={show ? `${key}-error` : undefined}
											onChange={(e) => {
												setDraft({ ...draft, [key]: e.target.value });
												if (!uncertain) setError("");
												setTouched({ ...touched, [key]: true });
											}}
											onBlur={() => setTouched((v) => ({ ...v, [key]: true }))}
										/>
										{i > 0 && <span>単位時間</span>}
									</div>
									<div id={`${key}-error`} role="alert" className={s.error}>
										{show &&
											(i
												? "0以上の整数を入力してください。"
												: "科目名を1〜100文字で入力してください。")}
									</div>
								</div>
							);
						})}
					</section>
					<Estimate data={data} />
					<div className={s.actions}>
						{error && (
							<p role="alert" className={s.error}>
								{error}
							</p>
						)}
						{conflict && (
							<div className={s.conflict}>
								<p role="alert">
									保存済みの内容と異なります。入力内容は残っています。
								</p>
								<p>
									保存済み　{conflict.name} ／ 必要 {conflict.requiredUnits}
									・実施 {conflict.scheduledUnits} 単位時間
								</p>
								<button type="button" onClick={() => accept(conflict)}>
									保存済みの内容を読み込む
								</button>
								<button
									type="button"
									onClick={() => {
										setSaved(conflict);
										setConflict(null);
									}}
								>
									入力内容を残して編集を続ける
								</button>
							</div>
						)}
						{uncertain ? (
							<button type="submit" disabled={!!busy}>
								保存結果を再確認
							</button>
						) : !loaded && !busy ? (
							<button type="button" onClick={() => location.reload()}>
								再読み込み
							</button>
						) : (
							<button
								className={s.save}
								type="submit"
								disabled={!!busy || !!conflict || (!!saved && pristine)}
							>
								<Save size={18} />
								{busy === "save"
									? "保存中…"
									: saved
										? "変更を保存"
										: "科目を保存"}
							</button>
						)}
					</div>
				</form>
				<footer>
					<Monitor size={16} />
					ローカル試作版 · 架空の科目を1件だけ保存できます。
				</footer>
			</main>
		</>
	);
}
function Estimate({ data }: { data?: Subject }) {
	const count =
		data && initialAssignments(data.requiredUnits, data.scheduledUnits);
	const pct = data?.requiredUnits
		? Math.min(100, (data.scheduledUnits / data.requiredUnits) * 100)
		: 0;
	return (
		<section className={s.estimate}>
			<h2>放送視聴課題</h2>
			<div className={s.total} aria-live="polite" aria-atomic="true">
				<div>初期課題数</div>
				<strong>{count ?? "—"}</strong> 枚
			</div>
			<div className={s.track} aria-hidden="true">
				<div style={{ width: `${pct}%` }} />
			</div>
			<dl>
				<div>
					<dt>自コースの実施時間</dt>
					<dd>{data?.scheduledUnits ?? "—"} 単位時間</dd>
				</div>
				<div>
					<dt>不足時間</dt>
					<dd>{count ?? "—"} 単位時間</dd>
				</div>
			</dl>
			<p>
				{data
					? "出欠や免除上限を反映する前の試算です。"
					: "科目名と時間を入力すると、初期課題数を試算します。"}
			</p>
		</section>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
