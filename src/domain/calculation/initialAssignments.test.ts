import { expect, test } from "vitest";
import { initialAssignments } from "./initialAssignments.js";

test.each([
	[10, 7, 3],
	[7, 7, 0],
	[5, 8, 0],
	[0, 0, 0],
	[4, 0, 4],
])(
	"required %i, scheduled %i gives %i initial assignments",
	(required, scheduled, expected) => {
		expect(initialAssignments(required, scheduled)).toBe(expected);
	},
);

test.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
	"rejects unsupported units %s",
	(value) => {
		expect(() => initialAssignments(value, 1)).toThrow(RangeError);
		expect(() => initialAssignments(1, value)).toThrow(RangeError);
	},
);
