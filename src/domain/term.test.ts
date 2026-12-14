import { expect, test } from "vitest";
import { parseUnits } from "./subject";
import { changeTerm, emptyTerm, InvalidChange } from "./term";

const sample = {
	id: crypto.randomUUID(),
	name: "Course A",
	requiredUnits: 10,
	scheduledUnits: 7,
	exemptionLimit: null,
};
const first = changeTerm(emptyTerm(), { kind: "addSubject", value: sample });
test("accepts full-width decimal digits without rounding or interpreting other syntax", () => {
	expect(parseUnits(" ０７ ")).toBe(7);
	for (const s of ["", " ", "３.５", "1e3", "③", "-1", "-0", "１ ２", "0x10"])
		expect(parseUnits(s)).toBeNaN();
});
test("subject identity and normalized names must be unique", () => {
	const second = { ...sample, id: crypto.randomUUID(), name: "course Ａ" };
	expect(() =>
		changeTerm(first, { kind: "addSubject", value: second }),
	).toThrow(InvalidChange);
	expect(() =>
		changeTerm(first, {
			kind: "addSubject",
			value: { ...sample, name: "Another" },
		}),
	).toThrow(InvalidChange);
	expect(() =>
		changeTerm(first, { kind: "editSubject", value: second }),
	).toThrow(InvalidChange);
	expect(() =>
		changeTerm(first, { kind: "removeSubject", id: second.id }),
	).toThrow(InvalidChange);
	expect(first.subjects).toEqual([sample]);
});
test("protects the precision of unit totals", () => {
	for (const key of ["requiredUnits", "scheduledUnits"]) {
		const value = {
			...sample,
			id: crypto.randomUUID(),
			name: "Course B",
			[key]: Number.MAX_SAFE_INTEGER,
		};
		expect(() => changeTerm(first, { kind: "addSubject", value })).toThrow(
			InvalidChange,
		);
	}
});
