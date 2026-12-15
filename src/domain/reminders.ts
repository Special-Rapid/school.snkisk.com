import { byTime } from "./lesson.ts";
import type { Term } from "./term.ts";

// All clock strings represent local Japan minutes, with no daylight-saving transitions.
export function due(term: Term, now: string) {
	const delay = term.reminderMinutes ?? 0;
	if (delay === -1) return [];
	const recorded = new Set(term.records.map((r) => r.lessonId));
	const threshold = Date.parse(`${now}:00+09:00`) - delay * 60000;
	return term.lessons
		.filter(
			(l) =>
				l.status === "confirmed" &&
				!recorded.has(l.id) &&
				Date.parse(`${l.date}T${l.end}:00+09:00`) <= threshold,
		)
		.sort(byTime);
}
