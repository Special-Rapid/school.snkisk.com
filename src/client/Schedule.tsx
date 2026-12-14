import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { timing } from "../domain/attendance";
import { byTime, type Lesson } from "../domain/lesson";
import type { Term } from "../domain/term";
import {
	calendarMonth,
	dayLabel,
	days,
	monthLabel,
	monthOffset,
} from "./dates";
import { LessonRow } from "./LessonRow";
import c from "./schedule.module.css";
import s from "./subject.module.css";

export type CalendarView = {
	month: string;
	day?: string;
	all?: boolean;
	upcoming?: boolean;
	filter?: string;
};

type CalendarProps = {
	lessons: Lesson[];
	today: string;
	view: CalendarView;
	select: (next: CalendarView) => void;
};
function Calendar({ lessons, today, view, select }: CalendarProps) {
	const { month, day } = view;
	const { lead, dates } = calendarMonth(month);
	const prev = monthOffset(month, -1),
		next = monthOffset(month, 1);
	const monthItems = lessons.filter((l) => l.date.startsWith(month));
	return (
		<section className={`${s.panel} ${c.calendar}`} aria-label="月間カレンダー">
			<div className={c.month}>
				<h2 aria-live="polite">{monthLabel(month)}</h2>
				<button
					type="button"
					className={c.today}
					onClick={() => select({ month: today.slice(0, 7), day: today })}
				>
					今日
				</button>
				<button
					type="button"
					aria-label="前の月"
					className={s.icon}
					disabled={!prev}
					onClick={() => prev && select({ month: prev })}
				>
					<ChevronLeft size={21} />
				</button>
				<button
					type="button"
					aria-label="次の月"
					className={s.icon}
					disabled={!next}
					onClick={() => next && select({ month: next })}
				>
					<ChevronRight size={21} />
				</button>
			</div>
			<div className={c.week}>
				{days.map((d) => (
					<span aria-hidden="true" key={d}>
						{d}
					</span>
				))}
				{dates.map((date, index) => {
					const items = monthItems.filter((l) => l.date === date);
					const fixed = items.filter((l) => l.status === "confirmed").length;
					const cancelled = items.filter(
						(l) => l.status === "cancelled",
					).length;
					const waiting = items.length - fixed - cancelled;
					const label = [
						dayLabel(date),
						fixed && `確定${fixed}件`,
						waiting && `調整中${waiting}件`,
						cancelled && `中止${cancelled}件`,
					]
						.filter(Boolean)
						.join(" ");
					return (
						<button
							key={date}
							type="button"
							aria-label={label}
							aria-pressed={date === day}
							aria-current={date === today ? "date" : undefined}
							className={c.date}
							style={index ? undefined : { gridColumnStart: lead + 1 }}
							onClick={() =>
								select({ month, day: day === date ? undefined : date })
							}
						>
							{index + 1}
							<span aria-hidden="true" className={c.dots}>
								{fixed > 0 && <i />}
								{waiting > 0 && <i className={c.pending} />}
								{cancelled > 0 && <i className={c.cancelled} />}
							</span>
						</button>
					);
				})}
			</div>
			<div className={c.legend}>
				<span>
					<i />
					確定
				</span>
				<span>
					<i className={c.pending} />
					調整中
				</span>
				<span>
					<i className={c.cancelled} />
					中止
				</span>
			</div>
		</section>
	);
}

type Props = Omit<CalendarProps, "lessons" | "today"> & {
	now: string;
	data: Term;
	edit: (date: string, record?: Lesson) => void;
	addSubject: () => void;
};
export function Schedule({ data, now, view, select, edit, addSubject }: Props) {
	const today = now.slice(0, 10);
	const { subjects } = data;
	const lessons = view.upcoming
		? data.lessons.filter((l) => timing(l, now) === "upcoming")
		: data.lessons;
	const { day, month, all } = view;
	const filter = view.filter ?? "";
	const subject = subjects.some((x) => x.id === filter) ? filter : "";
	const shown = lessons
		.filter(
			(item) =>
				(!subject || item.subjectId === subject) &&
				(all || (day ? item.date === day : item.date.startsWith(month))),
		)
		.sort(byTime);
	const addDate =
		day ?? (today.startsWith(month) || all ? today : `${month}-01`);
	return (
		<>
			<div className={s.title}>
				<h1>スクーリング予定</h1>
				{subjects.length > 0 && (
					<button
						type="button"
						className={s.save}
						onClick={() => edit(addDate)}
					>
						<Plus size={18} />
						予定を追加
					</button>
				)}
			</div>
			{!subjects.length ? (
				<div className={s.empty}>
					<CalendarDays size={28} />
					<h2>予定を登録するには科目が必要です</h2>
					<button type="button" onClick={addSubject}>
						科目を追加
					</button>
				</div>
			) : (
				<div className={c.split}>
					<Calendar
						lessons={lessons.filter((l) => !subject || l.subjectId === subject)}
						today={today}
						view={view}
						select={(next) => select({ ...next, filter: subject })}
					/>
					<section className={c.list}>
						<div className={c.filters}>
							<select
								aria-label="表示する科目"
								value={subject}
								onChange={(e) => select({ ...view, filter: e.target.value })}
							>
								<option value="">すべての科目</option>
								{subjects.map((s) => (
									<option key={s.id} value={s.id}>
										{s.name}
									</option>
								))}
							</select>
							<button
								type="button"
								aria-pressed={!!all}
								onClick={() => select({ month, all: !all, filter: subject })}
							>
								{all ? "月ごとに表示" : "全期間を表示"}
							</button>
						</div>
						<div className={c.listTitle}>
							<h2 aria-live="polite">
								{all
									? view.upcoming
										? "今後の確定授業"
										: "すべての予定"
									: day
										? dayLabel(day, false)
										: monthLabel(month)}
								<small>{shown.length}件</small>
							</h2>
							{day && (
								<button
									type="button"
									onClick={() => select({ month, filter: subject })}
								>
									月の一覧へ
								</button>
							)}
						</div>
						{shown.length === 0 ? (
							<div className={s.empty}>
								<CalendarDays size={26} />
								<p>予定はありません</p>
								{day && (
									<button type="button" onClick={() => edit(day)}>
										この日に追加
									</button>
								)}
							</div>
						) : (
							<div className={s.panel}>
								{shown.map((item, index) => (
									<div key={item.id} className={c.entry}>
										{all &&
											shown[index - 1]?.date.slice(0, 7) !==
												item.date.slice(0, 7) && (
												<h3>{monthLabel(item.date)}</h3>
											)}
										<LessonRow
											item={item}
											name={
												subjects.find((s) => s.id === item.subjectId)?.name ??
												""
											}
											onClick={() => edit(item.date, item)}
										/>
									</div>
								))}
							</div>
						)}
					</section>
				</div>
			)}
		</>
	);
}
