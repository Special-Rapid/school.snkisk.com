import { z } from "zod";
import type { Lesson } from "./lesson.ts";
import { units } from "./subject.ts";

export const attendance = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("present") }),
	z.strictObject({ status: z.literal("absent") }),
	z.strictObject({
		status: z.literal("partial"),
		creditedUnits: units.nullable(),
	}),
]);
export type Attendance = z.infer<typeof attendance>;

export function timing(item: Lesson, now: string) {
	if (item.status !== "confirmed") return "excluded";
	const start = `${item.date}T${item.start}`;
	const end = `${item.date}T${item.end}`;
	if (now < start) return "upcoming";
	if (now < end) return "inProgress";
	return "ended";
}
export function earned(item: Lesson, mark: Attendance | undefined) {
	switch (mark?.status) {
		case "present":
			return item.units;
		case "absent":
			return 0;
		case "partial":
			return mark.creditedUnits;
		default:
			return null;
	}
}

export function canCorrectLocation(item: Lesson, next: Lesson) {
	return (
		item.subjectId === next.subjectId &&
		item.date === next.date &&
		item.start === next.start &&
		item.end === next.end &&
		item.units === next.units &&
		item.status === next.status &&
		item.course === next.course
	);
}
