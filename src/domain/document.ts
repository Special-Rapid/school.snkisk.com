import { z } from "zod";
export const candidate = z.strictObject({
	kind: z.enum(["subject", "lesson", "change", "cancel"]),
	name: z.string(),
	credits: z.string(),
	required: z.string(),
	scheduled: z.string(),
	limit: z.string(),
	date: z.string(),
	start: z.string(),
	end: z.string(),
	units: z.string(),
	location: z.string(),
	course: z.enum(["own", "other", ""]),
});
export type Candidate = z.infer<typeof candidate>;
export const extraction = z.strictObject({ items: z.array(candidate) });
export const results = extraction.refine(
	(x) =>
		x.items.length <= 20 &&
		x.items.every((item) => Object.values(item).every((v) => v.length <= 100)),
);
export const maxBytes = 3 * 1024 * 1024;
export const fileTypes = [
	"application/pdf",
	"image/png",
	"image/jpeg",
] as const;
export const upload = z.strictObject({
	id: z.uuid(),
	consent: z.literal(true),
	analyticsNotice: z.literal(true).optional(),
	source: z.discriminatedUnion("type", [
		z.strictObject({
			type: z.literal("text"),
			text: z.string().trim().min(1).max(16000),
		}),
		z
			.strictObject({
				type: z.enum(fileTypes),
				data: z
					.string()
					.min(8)
					.max((maxBytes * 4) / 3)
					.base64(),
			})
			.refine(({ type, data }) => {
				if (type !== "application/pdf") return true;
				try {
					const pdf = atob(data);
					return (
						pdf.startsWith("%PDF-") &&
						pdf.includes(" obj") &&
						pdf.includes("startxref") &&
						pdf.trimEnd().endsWith("%%EOF")
					);
				} catch {
					return false;
				}
			})
			.refine(({ type, data }) =>
				data.startsWith(
					type === "application/pdf"
						? "JVBERi0"
						: type === "image/png"
							? "iVBORw0KGgo"
							: "/9j/",
				),
			),
	]),
});
export type Upload = z.infer<typeof upload>;
