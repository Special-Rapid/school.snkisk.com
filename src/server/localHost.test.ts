import { expect, test } from "vitest";
import { isLocalHost } from "./localHost";

test("the local API accepts only loopback names on its listening port", () => {
	expect(isLocalHost("127.0.0.1:5193", 5193)).toBe(true);
	expect(isLocalHost("localhost:5173", 5173)).toBe(true);
	for (const host of [
		undefined,
		"example.test:5193",
		"localhost.example.test:5193",
		"127.0.0.1:5194",
		"localhost",
	])
		expect(isLocalHost(host, 5193)).toBe(false);
	expect(isLocalHost("localhost", undefined)).toBe(false);
});
