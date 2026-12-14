import { CalendarDays, Monitor } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { type Change, type Snapshot, termName } from "../domain/term";
import { SubjectEditor, SubjectList } from "./Subjects";
import { readTerm } from "./storage";
import s from "./subject.module.css";

type Editor = { kind: "subject"; id?: string };
function success(change: Change) {
	switch (change.kind) {
		case "addSubject":
			return "科目を追加しました";
		case "editSubject":
			return "科目を更新しました";
		case "removeSubject":
			return "科目を削除しました";
	}
}
function App() {
	const [base, setBase] = useState<Snapshot>();
	const [error, setError] = useState(false);
	const [editor, setEditor] = useState<Editor>();
	const [notice, setNotice] = useState("");
	useEffect(() => {
		if (editor) return;
		let active = true;
		async function refresh() {
			try {
				const next = await readTerm();
				if (active) {
					setBase((old) => (old && old.version > next.version ? old : next));
					setError(false);
				}
			} catch {
				if (active) setError(true);
			}
		}
		void refresh();
		window.addEventListener("focus", refresh);
		return () => {
			active = false;
			window.removeEventListener("focus", refresh);
		};
	}, [editor]);
	useEffect(() => {
		if (!notice) return;
		const timer = window.setTimeout(() => setNotice(""), 3500);
		return () => window.clearTimeout(timer);
	}, [notice]);
	function close(updated?: Snapshot, change?: Change) {
		if (updated) setBase(updated);
		setNotice(change ? success(change) : "");
		setEditor(undefined);
	}
	return (
		<>
			<header>
				<div className={s.bar}>
					<img src="/mark.svg" width="40" height="40" alt="" />
					<strong>Schooling Manager</strong>
					<span>
						<CalendarDays size={17} />
						{termName}
					</span>
				</div>
			</header>
			<main tabIndex={-1}>
				{error && (
					<div role="alert" className={s.feedback}>
						最新データを取得できませんでした。接続を確認してください。
						<button type="button" onClick={() => location.reload()}>
							再読み込み
						</button>
					</div>
				)}
				{!base && !error && <p role="status">読み込み中…</p>}
				{base && (
					<>
						<SubjectList
							subjects={base.data.subjects}
							edit={(record) => setEditor({ kind: "subject", id: record?.id })}
						/>
						{editor?.kind === "subject" && (
							<SubjectEditor
								base={base}
								onRefresh={setBase}
								onClose={close}
								record={base.data.subjects.find((x) => x.id === editor.id)}
							/>
						)}
					</>
				)}
				<div role="status" className={s.notice}>
					{notice}
				</div>
				<footer>
					<Monitor size={16} />
					ローカル試作版 · 架空のデータでお試しください。
				</footer>
			</main>
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
