export const days = ["日", "月", "火", "水", "木", "金", "土"];
function firstOf(month: string) {
	return new Date(`${month}-01T00:00:00Z`);
}
export function monthOffset(month: string, delta: number) {
	const d = firstOf(month);
	d.setUTCMonth(d.getUTCMonth() + delta);
	if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) return undefined;
	return d.toISOString().slice(0, 7);
}

export function calendarMonth(month: string) {
	const first = firstOf(month),
		lead = first.getUTCDay();
	const last = firstOf(month);
	last.setUTCMonth(first.getUTCMonth() + 1, 0);
	return {
		lead,
		dates: Array.from(
			{ length: last.getUTCDate() },
			(_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
		),
	};
}

export function monthLabel(month: string) {
	return `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`;
}

export function dayLabel(date: string, year = true) {
	const d = new Date(`${date}T00:00:00Z`);
	return (
		(year ? `${date.slice(0, 4)}年` : "") +
		(d.getUTCMonth() + 1) +
		"月" +
		d.getUTCDate() +
		"日（" +
		days[d.getUTCDay()] +
		"）"
	);
}
