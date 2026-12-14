import { afterEach, expect, test, vi } from "vitest";
import { saveSubject } from "./storage";

const input = {
	name: "Example",
	requiredUnits: 10,
	scheduledUnits: 7,
	version: 2,
};
afterEach(() => vi.unstubAllGlobals());
test.each([
	[{ ...input, version: 3 }, "saved"],
	[{ ...input, version: 3, scheduledUnits: 8 }, "conflict"],
	[input, "failed"],
	[null, "failed"],
] as const)("reconciles a lost reply against %j", async (value, state) => {
	const request = vi
		.fn()
		.mockRejectedValueOnce(Error("lost"))
		.mockResolvedValueOnce(Response.json(value));
	vi.stubGlobal("fetch", request);
	expect((await saveSubject(input)).state).toBe(state);
	expect(request.mock.calls.map(([, init]) => init.method ?? "GET")).toEqual([
		"PUT",
		"GET",
	]);
});
test("never confirms a save if the reconciliation read fails", async () => {
	vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("offline")));
	await expect(saveSubject(input)).rejects.toThrow("offline");
});
