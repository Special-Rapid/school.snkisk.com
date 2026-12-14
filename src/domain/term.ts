import { z } from "zod";
import { subject, units } from "./subject.ts";

export const termId = "2026-fall";
export const termName = "2026年度 後期";
export const termData = z.strictObject({
	format: z.literal(1),
	subjects: z.array(subject).max(100),
});
export const snapshot = z.strictObject({
	id: z.literal(termId),
	version: units,
	requestId: z.uuid().nullable(),
	data: termData,
});
export type Snapshot = z.infer<typeof snapshot>;
export type Term = Snapshot["data"];
export function emptyTerm(): Term {
	return { format: 1, subjects: [] };
}

const change = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("addSubject"), value: subject }),
	z.strictObject({ kind: z.literal("editSubject"), value: subject }),
	z.strictObject({ kind: z.literal("removeSubject"), id: z.uuid() }),
]);
export type Change = z.infer<typeof change>;
export const mutation = z.strictObject({
	id: z.literal(termId),
	version: units,
	requestId: z.uuid(),
	change,
});
export type Mutation = z.infer<typeof mutation>;
export class InvalidChange extends Error {}

function normalized(name: string) {
	return name.normalize("NFKC").trim().toLowerCase();
}

export function changeTerm(term: Term, action: Change): Term {
	const { subjects } = term;
	switch (action.kind) {
		case "removeSubject": {
			if (!subjects.some((s) => s.id === action.id))
				throw new InvalidChange("科目が見つかりません。");
			return { ...term, subjects: subjects.filter((s) => s.id !== action.id) };
		}
		case "editSubject":
		case "addSubject": {
			const next = action.value;
			const exists = subjects.some((s) => s.id === next.id);
			if (exists !== (action.kind === "editSubject"))
				throw new InvalidChange("科目の登録状況を確認してください。");
			if (!exists && subjects.length >= 100)
				throw new InvalidChange("この試作版では100科目まで登録できます。");
			if (
				subjects.some(
					(s) =>
						s.id !== next.id && normalized(s.name) === normalized(next.name),
				)
			)
				throw new InvalidChange(
					"同じ名前の科目があります。科目名を変更してください。",
				);
			const updated = exists
				? subjects.map((s) => (s.id === next.id ? next : s))
				: [...subjects, next];
			for (const key of ["requiredUnits", "scheduledUnits"] as const) {
				if (!Number.isSafeInteger(updated.reduce((sum, s) => sum + s[key], 0)))
					throw new InvalidChange(
						"時間の合計が大きすぎます。入力を確認してください。",
					);
			}
			return { ...term, subjects: updated };
		}
	}
}
