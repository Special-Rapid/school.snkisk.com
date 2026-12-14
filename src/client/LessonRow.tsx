import { ChevronRight, MapPin } from "lucide-react";
import type { Lesson } from "../domain/lesson";
import { dayLabel } from "./dates";
import c from "./schedule.module.css";

export const courseNames = { own: "自コース", other: "別コース" };
export function statusName(status: Lesson["status"], course: Lesson["course"]) {
	switch (status) {
		case "considering":
			return "検討中";
		case "consulting":
			return "担任に相談中";
		case "confirmed":
			return course === "own" ? "確定" : "受講確定";
		case "cancelled":
			return course === "own" ? "中止" : "受講不可・中止";
	}
}
export function describe(item: Lesson, name: string) {
	return `${name}　${dayLabel(item.date)} ${item.start}〜${item.end}　${item.units}単位時間　${item.location || "場所未定"}　${courseNames[item.course]}・${statusName(item.status, item.course)}`;
}
export function LessonRow({
	item,
	name,
	onClick,
	outcome,
}: {
	item: Lesson;
	name: string;
	onClick: () => void;
	outcome?: { status: string; label: string };
}) {
	return (
		<button type="button" className={c.row} onClick={onClick}>
			<span className={c.when}>
				<time dateTime={item.date}>{dayLabel(item.date, !!outcome)}</time>
				<span>
					{item.start}〜{item.end}
				</span>
			</span>
			<span className={c.about}>
				<strong>{name}</strong>
				<span>
					{item.units}単位時間 · {courseNames[item.course]}
				</span>
				{item.location && (
					<span className={c.place}>
						<MapPin size={14} />
						{item.location}
					</span>
				)}
			</span>
			<span className={c.state} data-status={outcome?.status ?? item.status}>
				{outcome?.label ?? statusName(item.status, item.course)}
			</span>
			<ChevronRight size={18} />
		</button>
	);
}
