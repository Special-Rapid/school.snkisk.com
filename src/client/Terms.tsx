import { useState } from "react";
import { events, type Term, termLabel } from "../domain/term";
import p from "./planning.module.css";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import { activeTerm } from "./storage";
import s from "./subject.module.css";

export function CourseEditor(props: EditorProps) {
	const initial = props.base.data.courseName ?? "";
	const [value, setValue] = useState(initial);
	return (
		<RecordDialog
			{...props}
			compact
			title="所属コース"
			submitLabel="コースを保存"
			disableUnchanged
			dirty={value.trim() !== initial}
			action={{ kind: "setCourse", value: value.trim() }}
			onInvalid={() => {}}
			conflictDescription={(latest) =>
				`保存済みのコース　${latest.data.courseName || "未設定"}`
			}
		>
			<label htmlFor="courseName">{termLabel(activeTerm)} のコース名</label>
			<input
				id="courseName"
				value={value}
				maxLength={60}
				onChange={(e) => setValue(e.target.value)}
			/>
			<p className={p.meta}>
				空欄で未設定に戻せます。名前を変更しても、授業の自コース・別コースの区分は変わりません。
			</p>
		</RecordDialog>
	);
}
const years = Array.from({ length: 100 }, (_, i) => String(2000 + i));
const halves = ["spring", "fall"];
export function Terms({
	data,
	course,
	remind,
}: {
	data: Term;
	course: () => void;
	remind: () => void;
}) {
	const [year, half] = activeTerm.split("-");
	const [nextYear, setYear] = useState(year),
		[nextHalf, setHalf] = useState(half);
	const next = `${nextYear}-${nextHalf}`;
	const destination = new URLSearchParams({ term: next });
	return (
		<div className={p.plan}>
			<h1>学期と設定</h1>
			<h2>
				{termLabel(activeTerm)} · {data.courseName || "コース未設定"}
			</h2>
			<div className={p.controls}>
				<button type="button" onClick={course}>
					所属コースを編集
				</button>
				<button type="button" onClick={remind}>
					出欠の通知設定
				</button>
				<a href="#subjects">科目と免除上限</a>
			</div>
			<h2>学期の切り替え</h2>
			<p className={p.meta}>
				科目、授業、出欠、課題と設定は学期ごとに保存されます。新しい学期を開いても、今の記録は残ります。
			</p>
			<div className={p.controls}>
				<label>
					年度
					<select
						value={nextYear}
						onChange={(e) => setYear(years[e.target.selectedIndex] ?? year)}
					>
						{years.map((year) => (
							<option key={year} value={year}>
								{year}年度
							</option>
						))}
					</select>
				</label>
				<label>
					学期
					<select
						value={nextHalf}
						onChange={(e) => setHalf(halves[e.target.selectedIndex] ?? half)}
					>
						<option value="spring">前期</option>
						<option value="fall">後期</option>
					</select>
				</label>
				<button
					type="button"
					className={s.save}
					disabled={next === activeTerm}
					onClick={() => location.assign(`/?${destination.toString()}#home`)}
				>
					この学期を開く
				</button>
			</div>
			<h2>変更履歴</h2>
			<p className={p.meta}>
				この学期で履歴の記録を開始してからの直近30件です。
			</p>
			{data.recent?.length ? (
				<ul>
					{data.recent.map((entry) => (
						<li key={entry.version}>
							第{entry.version}版　{events[entry.kind]}
						</li>
					))}
				</ul>
			) : (
				<p>変更履歴はありません。</p>
			)}
		</div>
	);
}
