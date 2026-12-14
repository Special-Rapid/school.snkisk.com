import { z } from "zod";
export const units = z.number().int().nonnegative();
export const subject = z.strictObject({
	name: z.string().trim().min(1).max(100),
	requiredUnits: units,
	scheduledUnits: units,
	version: units,
});
export type Subject = z.infer<typeof subject>;
