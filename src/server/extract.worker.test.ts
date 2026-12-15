import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { build } from "vite";
import { expect, test } from "vitest";
import { model, reservation } from "./budget";

test("workerd sends a reserved request and never follows provider redirects", async () => {
	// Exercise the actual Worker fetch implementation. Substitute only the upstream server.
	const bundle = await build({
		configFile: false,
		logLevel: "silent",
		publicDir: false,
		build: {
			write: false,
			minify: false,
			lib: {
				entry: fileURLToPath(new URL("./extract.ts", import.meta.url)),
				formats: ["es"],
			},
		},
	});
	const [output] = Array.isArray(bundle) ? bundle : [bundle];
	if (!("output" in output)) throw Error("Missing extract bundle");
	const code = output.output[0].code;
	const calls: string[] = [];
	const worker = new Miniflare({
		compatibilityDate: "2026-07-29",
		modules: [
			{
				type: "ESModule",
				path: "entry.js",
				contents: `import {extract} from "./extract.js";
export default {fetch(request,env){
return extract(env,"test",{id:crypto.randomUUID(),consent:true,analyticsNotice:true,source:{type:"text",text:"数学Ⅰ　２単位　必要時間４時間　自コース実施時間６時間"}},{caller:"a",network:"b"});
}}`,
			},
			{ type: "ESModule", path: "extract.js", contents: code },
		],
		bindings: {
			AI_ENABLED: "1",
			AI_MONTHLY_USD: "1",
			OPENAI_API_KEY: "fixture",
		},
		d1Databases: ["DB"],
		kvNamespaces: ["IMPORT_METRICS"],
		outboundService: async (req: { url: string }) => {
			calls.push(req.url);
			if (calls.length === 2)
				return Response.redirect("https://example.org/other", 307);
			return Response.json({
				model,
				status: "completed",
				usage: { input_tokens: 100, output_tokens: 10 },
				output: [
					{
						type: "message",
						content: [
							{
								type: "output_text",
								text: '{"items":[{"kind":"subject","name":"数学Ⅰ","credits":2,"required":4,"scheduled":6,"limit":null}]}',
							},
						],
					},
				],
			});
		},
	});
	try {
		const db = await worker.getD1Database("DB");
		for (const file of [
			"0001_school",
			"0002_ai_usage",
			"0003_import_recovery",
		]) {
			const sql = readFileSync(
				new URL(`../../migrations/${file}.sql`, import.meta.url),
				"utf8",
			);
			await db.batch(
				sql
					.split(";")
					.filter((q) => q.trim())
					.map((q) => db.prepare(q)),
			);
		}
		await db
			.prepare(
				"INSERT INTO accounts(owner,credential,public_key,counter,scope,expires) VALUES('one','fixture','[]',0,'test',unixepoch()+300)",
			)
			.run();
		if (
			await db
				.prepare(
					"SELECT strftime('%Y-%m','now')<>strftime('%Y-%m','now','+120 seconds') AS closed",
				)
				.first("closed")
		)
			return;
		const first = await worker.dispatchFetch("https://school.example/");
		expect(first.status).toBe(200);
		expect(await first.json()).toMatchObject({
			items: [
				{
					name: "数学Ⅰ",
					credits: "2",
					required: "4",
					scheduled: "6",
					limit: "",
				},
			],
		});
		const kv = await worker.getKVNamespace("IMPORT_METRICS");
		const { keys } = await kv.list();
		expect(keys).toHaveLength(1);
		expect(keys[0].name).toMatch(/^[0-9a-f-]{36}$/);
		expect(keys[0].expiration).toBeCloseTo(Date.now() / 1000 + 2592000, -1);
		expect(await kv.get(keys[0].name, "json")).toEqual([
			{
				kind: "subject",
				credits: 2,
				required: 4,
				scheduled: 6,
				limit: null,
				missingName: false,
			},
		]);
		const second = await worker.dispatchFetch("https://school.example/");
		expect(second.status).toBe(502);
		expect(calls).toEqual(Array(2).fill("https://api.openai.com/v1/responses"));
		expect(
			(
				await db
					.prepare("SELECT settled,amount FROM ai_usage ORDER BY rowid")
					.all()
			).results,
		).toEqual([
			{ settled: 1, amount: 120 },
			{ settled: 0, amount: reservation },
		]);
	} finally {
		await worker.dispose();
	}
}, 20000);
