import { Bell, Settings } from "lucide-react";
import { useState } from "react";
import type { Lesson } from "../domain/lesson";
import { due } from "../domain/reminders";
import type { Term } from "../domain/term";
import { dayLabel } from "./dates";
import p from "./planning.module.css";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import s from "./subject.module.css";

const choices = [
	{ value: 0, text: "授業終了時" },
	{ value: 15, text: "終了15分後" },
	{ value: 60, text: "終了1時間後" },
	{ value: -1, text: "表示しない" },
] as const;
function choice(data: Term) {
	return choices.find((c) => c.value === data.reminderMinutes) ?? choices[0];
}
export function ReminderEditor(props: EditorProps) {
	const initial = choice(props.base.data);
	const [value, setValue] = useState(initial.value);
	return (
		<RecordDialog
			{...props}
			compact
			disableUnchanged
			title="出欠の通知設定"
			action={{ kind: "setReminder", value }}
			dirty={value !== initial.value}
			submitLabel="設定を保存"
			onInvalid={() => {}}
			conflictDescription={(base) =>
				`現在の設定は「${choice(base.data).text}」です。`
			}
		>
			<label htmlFor="delay">未入力の出欠を知らせるタイミング</label>
			<select
				id="delay"
				value={value}
				onChange={(e) => {
					const option = choices.find(
						(c) => String(c.value) === e.target.value,
					);
					if (option) setValue(option.value);
				}}
			>
				{choices.map((c) => (
					<option key={c.value} value={c.value}>
						{c.text}
					</option>
				))}
			</select>
			<p className={p.meta}>
				この学期の設定です。アプリを開いている間だけ画面内に表示します。端末へのプッシュ通知はありません。
			</p>
		</RecordDialog>
	);
}
export function Reminders({
	data,
	now,
	mark,
	settings,
}: {
	data: Term;
	now: string;
	mark: (item: Lesson) => void;
	settings: () => void;
}) {
	const [later, setLater] = useState(new Map<string, number>());
	const clock = Date.parse(`${now}:00+09:00`);
	const list = due(data, now).filter((l) => (later.get(l.id) ?? 0) <= clock);
	const item = list[0];
	if (!item) return null;
	const name = data.subjects.find((s) => s.id === item.subjectId)?.name;
	return (
		<aside aria-label="出欠の確認" className={p.alert}>
			<div role="status">
				<strong>
					<Bell size={16} />
					出欠が未入力です（{list.length}件）
				</strong>
				<p>
					{dayLabel(item.date, false)} {item.start}〜{item.end} · {name}
				</p>
			</div>
			<div className={p.actions}>
				<button type="button" className={s.save} onClick={() => mark(item)}>
					出欠を記録
				</button>
				<button
					type="button"
					onClick={() =>
						setLater(new Map(later).set(item.id, clock + 30 * 60000))
					}
				>
					30分後に再表示
				</button>
				<button type="button" aria-label="出欠の通知設定" onClick={settings}>
					<Settings size={17} />
				</button>
			</div>
		</aside>
	);
}
