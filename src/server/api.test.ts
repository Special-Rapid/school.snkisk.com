import { Miniflare } from "miniflare";
import { expect, test } from "vitest";
import { localApi } from "./api";

test("D1 creates once and rejects stale writes without losing stored data", async () => {
	const env = new Miniflare({
		modules: true,
		script: "export default {}",
		d1Databases: ["DB"],
	});
	try {
		const binding = await env.getD1Database("DB");
		const api = await localApi(binding);
		const headers = {
			"X-School-Local": "1",
			"Content-Type": "application/json",
		};
		const write = (body: unknown) =>
			api.request("/api/subject", {
				method: "PUT",
				headers,
				body: JSON.stringify(body),
			});
		const read = async () =>
			(await api.request("/api/subject", { headers })).json();
		expect(await read()).toBeNull();
		expect((await api.request("/api/subject")).status).toBe(403);
		const input = {
			name: " Sample ",
			requiredUnits: 10,
			scheduledUnits: 7,
			version: 0,
		};
		for (const invalid of [
			{ name: "   " },
			{ requiredUnits: "" },
			{ requiredUnits: -1 },
			{ scheduledUnits: 1.5 },
			{ version: null },
			{ scheduledUnits: 2 ** 53 },
		])
			expect((await write({ ...input, ...invalid })).status).toBe(400);
		const creates = await Promise.all([write(input), write(input)]);
		expect(creates.map((r) => r.status).sort()).toEqual([200, 409]);
		expect(await read()).toEqual({ ...input, name: "Sample", version: 1 });
		const edits = await Promise.all(
			[8, 0].map((scheduledUnits) =>
				write({ ...input, version: 1, scheduledUnits }),
			),
		);
		expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
		const stored = await edits.find((r) => r.ok)?.json();
		expect(await read()).toEqual(stored);
		expect(stored).toMatchObject({ version: 2 });
		expect((await write(input)).status).toBe(409);
		expect(await read()).toEqual(stored);
	} finally {
		await env.dispose();
	}
}, 20000);
