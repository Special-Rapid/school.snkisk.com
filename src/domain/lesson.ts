import { z } from "zod";
import { units } from "./subject.ts";

export const lesson = z
	.strictObject({
		id: z.uuid(),
		subjectId: z.uuid(),
		date: z.iso.date().refine((value) => !value.startsWith("0000")),
		start: z.iso.time({ precision: -1 }),
		end: z.iso.time({ precision: -1 }),
		units: units.positive(),
		location: z.string().trim().max(100),
		course: z.enum(["own", "other"]),
		status: z.enum(["confirmed", "considering", "consulting", "cancelled"]),
	})
	.refine((value) => value.start < value.end, { path: ["end"] })
	.refine(
		(value) =>
			value.course === "other" ||
			value.status === "confirmed" ||
			value.status === "cancelled",
		{ path: ["status"] },
	);
export type Lesson = z.infer<typeof lesson>;

export function japanTime(date = new Date()) {
	return new Date(date.getTime() + 9 * 60 * 60 * 1000)
		.toISOString()
		.slice(0, 16);
}
export function byTime(a: Lesson, b: Lesson) {
	return (
		a.date.localeCompare(b.date) ||
		a.start.localeCompare(b.start) ||
		a.end.localeCompare(b.end)
	);
}
export function ownUnits(lessons: Lesson[], subjectId: string) {
	return lessons.reduce(
		(sum, item) =>
			item.subjectId === subjectId &&
			item.status === "confirmed" &&
			item.course === "own"
				? sum + item.units
				: sum,
		0,
	);
}
