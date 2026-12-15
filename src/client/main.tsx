import {
	BookOpen,
	Calculator,
	CalendarDays,
	ClipboardCheck,
	LayoutDashboard,
	Monitor,
	NotebookPen,
	Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { japanTime } from "../domain/lesson";
import { type Change, type Snapshot, termLabel } from "../domain/term";
import { AttendanceEditor, AttendanceList } from "./Attendance";
import { Gate, SessionControls } from "./Gate";
import { Home } from "./Home";
import { ImportEditor } from "./ImportEditor";
import { LessonEditor } from "./LessonEditor";
import { Planner } from "./Planner";
import p from "./planning.module.css";
import { ReminderEditor, Reminders } from "./Reminders";
import { type CalendarView, Schedule } from "./Schedule";
import { SubjectEditor, SubjectList } from "./Subjects";
import { activeTerm, readTerm } from "./storage";
import s from "./subject.module.css";
import { CourseEditor, Terms } from "./Terms";
import { WorkEditor, WorkList } from "./Work";

type Editor =
	| { kind: "import" }
	| { kind: "course" }
	| { kind: "reminder" }
	| { kind: "work"; id: string }
	| { kind: "attendance"; id: string }
	| { kind: "subject"; id?: string }
	| { kind: "lesson"; id?: string; date: string; subjectId?: string };
const pages = [
	{ id: "home", label: "ホーム", title: "学習状況", Icon: LayoutDashboard },
	{
		id: "schedule",
		label: "予定",
		title: "スクーリング予定",
		Icon: CalendarDays,
	},
	{ id: "attendance", label: "出欠", title: "出欠管理", Icon: ClipboardCheck },
	{ id: "work", label: "課題", title: "放送視聴課題", Icon: NotebookPen },
	{ id: "subjects", label: "科目", title: "履修科目", Icon: BookOpen },
	{ id: "plan", label: "試算", title: "出席シミュレーター", Icon: Calculator },
];
const settings = {
	id: "settings",
	label: "設定",
	title: "学期と設定",
	Icon: Settings,
};
function currentPage() {
	if (location.hash === "#settings") return settings;
	return (
		pages.find((p) => p.id === location.hash.slice(1).split("/")[0]) ?? pages[0]
	);
}
function calendarView(): CalendarView {
	const month = japanTime().slice(0, 7);
	const upcoming = location.hash === "#schedule/upcoming";
	return {
		month,
		upcoming,
		all: upcoming || location.hash === "#schedule/all",
	};
}
function useClock() {
	const [now, setNow] = useState(() => japanTime());
	useEffect(() => {
		let timer: number;
		function refresh() {
			window.clearTimeout(timer);
			setNow(japanTime());
			timer = window.setTimeout(refresh, 60000 - (Date.now() % 60000) + 25);
		}
		refresh();
		window.addEventListener("focus", refresh);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("focus", refresh);
		};
	}, []);
	return now;
}
function success(change: Change) {
	switch (change.kind) {
		case "import":
			return `${change.entries.length}件を取り込みました`;
		case "setCourse":
			return "所属コースを保存しました";
		case "setReminder":
			return "通知設定を保存しました";
		case "setWork":
			return "課題の記録を保存しました";
		case "setAttendance":
			return change.value ? "出欠を保存しました" : "未確認に戻しました";
		case "addLesson":
			return "予定を追加しました";
		case "editLesson":
			return "予定を更新しました";
		case "removeLesson":
			return "予定を削除しました";
		case "addSubject":
			return "科目を追加しました";
		case "editSubject":
			return "科目を更新しました";
		case "removeSubject":
			return "科目を削除しました";
	}
}
function App({ scope }: { scope?: string }) {
	const [page, setPage] = useState(currentPage);
	const now = useClock();
	const today = now.slice(0, 10);
	const [view, select] = useState<CalendarView>(calendarView);
	useEffect(() => {
		function navigate() {
			const target = currentPage();
			if (target.id === "schedule") select(calendarView());
			setPage(target);
			setNotice("");
			window.scrollTo(0, 0);
			document.querySelector("main")?.focus({ preventScroll: true });
		}
		window.addEventListener("hashchange", navigate);
		return () => window.removeEventListener("hashchange", navigate);
	}, []);
	useEffect(() => {
		document.title = `${page.title} | Schooling Manager`;
	}, [page]);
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
	const marking =
		editor?.kind === "attendance"
			? base?.data.lessons.find((item) => item.id === editor.id)
			: undefined;
	function close(updated?: Snapshot, change?: Change) {
		if (updated) setBase(updated);
		if (change?.kind === "addLesson" || change?.kind === "editLesson") {
			const { date, subjectId } = change.value;
			select({
				month: date.slice(0, 7),
				day: date,
				filter: view.filter === subjectId ? subjectId : undefined,
			});
		}
		setNotice(change ? success(change) : "");
		setEditor(undefined);
	}
	return (
		<>
			<header>
				<div className={s.bar}>
					<img src="/mark.svg" width="40" height="40" alt="" />
					<strong>Schooling Manager</strong>
					{scope && <SessionControls scope={scope} />}
					<span>
						<a
							href="#settings"
							className={p.termLink}
							aria-label={`${termLabel(activeTerm)} 学期と設定`}
						>
							<CalendarDays size={17} />
							{termLabel(activeTerm)}
						</a>
					</span>
				</div>
				<nav aria-label="メイン" className={s.navigation}>
					{pages.map(({ id, label, Icon }) => (
						<a
							href={`#${id}`}
							key={id}
							aria-current={page.id === id ? "page" : undefined}
						>
							<Icon size={21} />
							{label}
						</a>
					))}
				</nav>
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
						<Reminders
							key={base.data.reminderMinutes ?? 0}
							data={base.data}
							now={now}
							mark={(item) => setEditor({ kind: "attendance", id: item.id })}
							settings={() => setEditor({ kind: "reminder" })}
						/>
						{(page.id === "settings" ||
							page.id === "subjects" ||
							page.id === "schedule") && (
							<button
								type="button"
								onClick={() => setEditor({ kind: "import" })}
							>
								書類から取り込む
							</button>
						)}
						{editor?.kind === "import" && (
							<ImportEditor base={base} onRefresh={setBase} onClose={close} />
						)}
						{page.id === "settings" && (
							<Terms
								data={base.data}
								course={() => setEditor({ kind: "course" })}
								remind={() => setEditor({ kind: "reminder" })}
							/>
						)}
						{editor?.kind === "course" && (
							<CourseEditor base={base} onRefresh={setBase} onClose={close} />
						)}
						{page.id === "plan" && <Planner data={base.data} now={now} />}
						{editor?.kind === "reminder" && (
							<ReminderEditor base={base} onClose={close} onRefresh={setBase} />
						)}
						{page.id === "home" && (
							<Home
								data={base.data}
								now={now}
								subject={(id) => setEditor({ kind: "subject", id })}
								lesson={(item) =>
									setEditor({ kind: "lesson", id: item.id, date: item.date })
								}
								addLesson={(subjectId) =>
									setEditor({ kind: "lesson", date: today, subjectId })
								}
								attendance={(item) =>
									setEditor({ kind: "attendance", id: item.id })
								}
							/>
						)}
						{page.id === "schedule" && (
							<Schedule
								data={base.data}
								now={now}
								view={view}
								select={select}
								edit={(date, record) =>
									setEditor({
										kind: "lesson",
										id: record?.id,
										date,
										subjectId: base.data.subjects.find(
											(s) => s.id === view.filter,
										)?.id,
									})
								}
								addSubject={() => setEditor({ kind: "subject" })}
							/>
						)}
						{editor?.kind === "lesson" && (
							<LessonEditor
								base={base}
								onRefresh={setBase}
								onClose={close}
								record={base.data.lessons.find((x) => x.id === editor.id)}
								date={editor.date}
								subjectId={editor.subjectId}
							/>
						)}
						{page.id === "attendance" && (
							<AttendanceList
								data={base.data}
								now={now}
								edit={(item) => setEditor({ kind: "attendance", id: item.id })}
							/>
						)}
						{marking && (
							<AttendanceEditor
								item={marking}
								base={base}
								onClose={close}
								onRefresh={setBase}
							/>
						)}
						{page.id === "work" && (
							<WorkList
								data={base.data}
								now={now}
								edit={(id) => setEditor({ kind: "work", id })}
							/>
						)}
						{editor?.kind === "work" && (
							<WorkEditor
								id={editor.id}
								base={base}
								onRefresh={setBase}
								onClose={close}
							/>
						)}
						{page.id === "subjects" && (
							<SubjectList
								subjects={base.data.subjects}
								edit={(record) =>
									setEditor({ kind: "subject", id: record?.id })
								}
							/>
						)}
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
					{base && (
						<button
							className={p.settings}
							type="button"
							onClick={() => setEditor({ kind: "reminder" })}
						>
							<Settings size={16} />
							通知設定
						</button>
					)}
					<a className={p.termLink} href="#settings">
						学期と設定
					</a>
					<Monitor size={16} />
					{scope
						? "個人用の試算です。正式な認定結果は学校で確認してください。"
						: "ローカル試作版 · 架空のデータでお試しください。"}
					{scope && <SessionControls scope={scope} remove />}
				</footer>
			</main>
		</>
	);
}
const root = document.getElementById("root");
if (root)
	createRoot(root).render(
		import.meta.env.PROD ? (
			<Gate>{(scope) => <App key={scope} scope={scope} />}</Gate>
		) : (
			<App />
		),
	);
