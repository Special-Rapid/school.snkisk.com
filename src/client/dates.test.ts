import { expect, test } from "vitest";
import { calendarMonth, dayLabel, monthOffset } from "./dates";

test("month navigation crosses years and clamps to supported calendar years", () => {
	expect(monthOffset("2026-12", 1)).toBe("2027-01");
	expect(monthOffset("2027-01", -1)).toBe("2026-12");
	expect(monthOffset("0001-01", -1)).toBeUndefined();
	expect(monthOffset("9999-12", 1)).toBeUndefined();
});
test("calendar uses Sunday as the first column and includes leap days", () => {
	expect(calendarMonth("2026-02")).toMatchObject({ lead: 0 });
	expect(calendarMonth("2026-02").dates).toHaveLength(28);
	expect(calendarMonth("2028-02").dates.at(-1)).toBe("2028-02-29");
	expect(calendarMonth("2026-12").lead).toBe(2);
	expect(dayLabel("2026-12-12")).toBe("2026年12月12日（土）");
});
