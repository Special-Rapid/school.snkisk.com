import { z } from "zod";
export const units = z.number().int().nonnegative();
export const subjectFields = {
	credits: units.positive().optional(),
	name: z.string().trim().min(1).max(100),
	requiredUnits: units,
	scheduledUnits: units,
};
export const subject = z
	.strictObject({
		id: z.uuid(),
		...subjectFields,
		exemptionLimit: units.nullable(),
	})
	.refine(
		(s) => s.exemptionLimit === null || s.exemptionLimit <= s.requiredUnits,
		{ path: ["exemptionLimit"] },
	);
export type Subject = z.infer<typeof subject>;

export function parseUnits(raw: string) {
	const text = raw
		.trim()
		.replace(/[０-９]/g, (digit) =>
			String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
		);
	return /^\d+$/.test(text) ? Number(text) : NaN;
}
