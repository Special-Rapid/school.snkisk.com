import { type Attendance, earned, timing } from "../attendance.ts";
import { byTime, type Lesson, ownUnits } from "../lesson.ts";
import type { Subject } from "../subject.ts";
import { type Coursework, noWork, type Term } from "../term.ts";
import { initialAssignments } from "./initialAssignments.ts";

function sumUnits(items: Lesson[]) {
	return items.reduce((n, item) => n + item.units, 0);
}
function forSubject(
	subject: Subject,
	items: Lesson[],
	marks: Map<string, Attendance>,
	now: string,
	counts: Coursework,
) {
	const {
		requiredUnits: required,
		scheduledUnits: scheduled,
		exemptionLimit: limit,
	} = subject;
	const upcoming: Lesson[] = [],
		unconfirmed: Lesson[] = [],
		pending: Lesson[] = [],
		inProgress: Lesson[] = [];
	let attended = 0,
		missed = 0,
		other = 0;
	for (const item of items) {
		switch (timing(item, now)) {
			case "excluded":
				break;
			case "upcoming":
				upcoming.push(item);
				break;
			case "inProgress":
				inProgress.push(item);
				break;
			case "ended": {
				const mark = marks.get(item.id);
				const actual = earned(item, mark);
				if (actual === null) {
					if (mark) pending.push(item);
					else unconfirmed.push(item);
					break;
				}
				attended += actual;
				if (item.course === "own") missed += item.units - actual;
				else other += actual;
				break;
			}
		}
	}
	const future = sumUnits(upcoming);
	const progress = Math.min(required, attended);
	const gap = required - progress;
	const projectedGap = Math.max(0, gap - future);
	// This estimate uses the full declared own schedule, even when only
	// part of it has been entered into the calendar. Never add its slots twice.
	const provisionalGap = Math.max(0, required - (scheduled - missed) - other);
	const extra = (need: number) =>
		limit === null ? null : Math.max(0, need - limit);
	const assignments =
		limit === null ? provisionalGap : Math.min(limit, provisionalGap);
	const recognizedUnits = Math.min(counts.recognized, limit ?? required, gap);
	return {
		...counts,
		recognizedUnits,
		afterRecognition: gap - recognizedUnits,
		remaining: Math.max(0, assignments - counts.submitted),
		unconfirmedWork: counts.submitted - counts.recognized,
		forecast: Math.min(projectedGap, limit ?? required),
		subject,
		attended,
		progress,
		missed,
		other,
		unconfirmed,
		pending,
		inProgress,
		upcoming,
		unknownUnits: sumUnits(unconfirmed),
		pendingUnits: sumUnits(pending),
		unscheduled: scheduled - ownUnits(items, subject.id),
		initial: initialAssignments(required, scheduled),
		future,
		gap,
		projectedGap,
		plannedProgress: Math.min(gap, future),
		provisionalGap,
		assignments,
		provisionalExtra: extra(provisionalGap),
		additionalNow: extra(gap),
		additionalAfterPlanned: extra(projectedGap),
		absenceMargin:
			limit === null
				? null
				: Math.min(future, Math.max(0, attended + future - (required - limit))),
	};
}

export type SubjectProgress = ReturnType<typeof forSubject>;

export function buildProgress(term: Term, now: string) {
	const marks = new Map(term.records.map((r) => [r.lessonId, r.value]));
	const lessons = [...term.lessons].sort(byTime);
	const work = new Map(term.work.map((w) => [w.subjectId, w.counts]));
	const rows = term.subjects.map((subject) =>
		forSubject(
			subject,
			lessons.filter((l) => l.subjectId === subject.id),
			marks,
			now,
			work.get(subject.id) ?? noWork,
		),
	);
	const sum = (value: (row: SubjectProgress) => number) =>
		rows.reduce((n, row) => n + value(row), 0);
	const upcoming = lessons.filter((l) => timing(l, now) === "upcoming");
	const inProgress = lessons.filter((l) => timing(l, now) === "inProgress");
	return {
		rows,
		upcoming,
		inProgress,
		required: sum((r) => r.subject.requiredUnits),
		scheduled: sum((r) => r.subject.scheduledUnits),
		attended: sum((r) => r.attended),
		progress: sum((r) => r.progress),
		future: sum((r) => r.future),
		plannedProgress: sum((r) => r.plannedProgress),
		unconfirmed: sum((r) => r.unconfirmed.length),
		unknownUnits: sum((r) => r.unknownUnits),
		pending: sum((r) => r.pending.length),
		pendingUnits: sum((r) => r.pendingUnits),
		knownLimit: sum((r) => r.subject.exemptionLimit ?? 0),
		absenceMargin: sum((r) => r.absenceMargin ?? 0),
		unknownLimits: rows.filter((r) => r.subject.exemptionLimit === null).length,
		remaining: sum((r) => r.remaining),
		submitted: sum((r) => r.submitted),
		recognized: sum((r) => r.recognized),
		unconfirmedWork: sum((r) => r.unconfirmedWork),
		afterRecognition: sum((r) => r.afterRecognition),
		assignments: sum((r) => r.assignments),
		initial: sum((r) => r.initial),
		gap: sum((r) => r.gap),
		projectedGap: sum((r) => r.projectedGap),
		provisionalExtra: sum((r) => r.provisionalExtra ?? 0),
		additionalNow: sum((r) => r.additionalNow ?? 0),
		additionalAfterPlanned: sum((r) => r.additionalAfterPlanned ?? 0),
	};
}
