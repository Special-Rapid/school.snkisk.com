import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { Miniflare, type Request as WorkerRequest } from "miniflare";
import { chromium } from "playwright";
import { build } from "vite";
import { emptyTerm, termId } from "../src/domain/term.ts";

// Only the browser, the Worker and ephemeral storage participate. No real account.
const origin = "https://school.invalid";
const bundle = await build({
	configFile: false,
	logLevel: "silent",
	publicDir: false,
	build: {
		write: false,
		minify: false,
		lib: { entry: resolve("src/server/live.ts"), formats: ["es"] },
	},
});
const output = Array.isArray(bundle) ? bundle[0] : bundle;
if (!("output" in output)) throw Error("Missing Worker bundle");

const samples = [
	["pdf", "application/pdf", "数学"],
	["png", "image/png", "美術"],
	["jpeg", "image/jpeg", "英語"],
] as const;
let calls = 0;
let expectedData = "";
const worker = new Miniflare({
	compatibilityDate: "2026-07-29",
	modules: [
		{
			type: "ESModule",
			path: "entry.js",
			contents: `import {live} from "./live.js";
const app=live("https://school.invalid");
export default {fetch(req,env){return app.fetch(req,{...env,AUTH_LIMIT:{limit:async()=>({success:true})}})}}`,
		},
		{ type: "ESModule", path: "live.js", contents: output.output[0].code },
	],
	bindings: {
		AI_ENABLED: "1",
		AI_MONTHLY_USD: "50",
		OPENAI_API_KEY: "fixture",
	},
	d1Databases: ["DB"],
	kvNamespaces: ["IMPORT_METRICS"],
	outboundService: async (req: WorkerRequest) => {
		assert.equal(req.url, "https://api.openai.com/v1/responses");
		const payload = (await req.json()) as {
			model: string;
			input: {
				content: { type: string; file_data?: string; image_url?: string }[];
			}[];
		};
		const part = payload.input[0].content[0];
		const [ext, , name] = samples[calls];
		assert.equal(payload.model, "gpt-6-luna");
		assert.equal(part.type, ext === "pdf" ? "input_file" : "input_image");
		assert(
			(part.file_data ?? part.image_url) === expectedData,
			"Source bytes changed",
		);
		calls++;
		const items = [
			{
				kind: "subject",
				name,
				credits: 2,
				required: 4,
				scheduled: 6,
				limit: null,
			},
		];
		return Response.json({
			model: payload.model,
			status: "completed",
			usage: { input_tokens: 100, output_tokens: 10 },
			output: [
				{
					type: "message",
					content: [{ type: "output_text", text: JSON.stringify({ items }) }],
				},
			],
		});
	},
});
const browser = await chromium.launch({
	args: [
		"--host-resolver-rules=MAP * ~NOTFOUND",
		"--disable-background-networking",
	],
});
try {
	const db = await worker.getD1Database("DB");
	for (const file of readdirSync("migrations")
		.filter((n) => n.endsWith(".sql"))
		.sort()) {
		const sql = readFileSync(resolve("migrations", file), "utf8");
		await db.batch(
			sql
				.split(";")
				.filter((x) => x.trim())
				.map((q) => db.prepare(q)),
		);
	}
	// The app deliberately pauses new reservations in the final two minutes of a UTC month.
	const now = new Date();
	const until =
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - now.getTime();
	if (until <= 180000) await wait(until + 1000);
	const session = crypto.randomUUID();
	await db.batch([
		db
			.prepare(
				"INSERT INTO accounts(owner,credential,public_key,counter,session_hash,scope,expires) VALUES('one','fixture','[]',0,?,'test',unixepoch()+1800)",
			)
			.bind(createHash("sha256").update(session).digest("base64")),
		db
			.prepare(
				"INSERT INTO terms(id,version,requestId,data) VALUES(?,0,NULL,?)",
			)
			.bind(`one:${termId}`, JSON.stringify(emptyTerm())),
	]);
	const doc = await browser.newPage();
	const page = await browser.newPage({
		viewport: { width: 390, height: 844 },
		locale: "ja",
		serviceWorkers: "block",
	});
	page.setDefaultTimeout(10000);
	let writes = 0;
	let consented = false;
	let dropRead = false;
	const dist = resolve("dist");
	await page.route("**/*", async (route) => {
		const req = route.request(),
			u = new URL(req.url());
		if (u.origin !== origin) return route.abort();
		if (!u.pathname.startsWith("/api/")) {
			const path = resolve(
				dist,
				u.pathname === "/" ? "index.html" : u.pathname.slice(1),
			);
			if (!path.startsWith(dist + sep)) return route.abort();
			return route.fulfill({ path });
		}
		const headers = { ...req.headers(), cookie: `__Host-school=${session}` };
		if (u.pathname === "/api/import" && req.method() === "POST") {
			assert(consented, "Unexpected import before explicit submission");
			consented = false;
		}
		const saving = u.pathname === "/api/term" && req.method() === "PUT";
		if (saving && ++writes === 1) {
			// Another editor wins the first race.
			const other = await worker.dispatchFetch(req.url(), {
				method: "PUT",
				headers,
				body: JSON.stringify({
					...req.postDataJSON(),
					requestId: crypto.randomUUID(),
					change: { kind: "setCourse", value: "別画面コース" },
				}),
			});
			assert.equal(other.status, 200);
		}
		if (dropRead && u.pathname === "/api/term" && req.method() === "GET") {
			dropRead = false;
			return route.abort();
		}
		const res = await worker.dispatchFetch(req.url(), {
			method: req.method(),
			headers,
			body: req.postData() ?? undefined,
		});
		if (saving && writes === 1) assert.equal(res.status, 409);
		if (saving && writes === 3) {
			// The second import commits but both the acknowledgement and first read are lost.
			assert.equal(res.status, 200);
			dropRead = true;
			return route.abort();
		}
		return route.fulfill({
			status: res.status,
			contentType: "application/json",
			body: await res.text(),
		});
	});
	const button = (text: string) =>
		page.getByText(text, { exact: true }).first();
	for (const [index, [ext, mimeType, name]] of samples.entries()) {
		await doc.setContent(
			`<h1>${name}</h1><p>2単位 必要時間4時間 自コース実施時間6時間</p>`,
		);
		const buffer =
			ext === "pdf" ? await doc.pdf() : await doc.screenshot({ type: ext });
		expectedData = `data:${mimeType};base64,${buffer.toString("base64")}`;
		await page.goto(origin);
		await button("科目").click();
		await button("書類から取り込む").click();
		const dialog = page.getByRole("dialog");
		if (index === 0) {
			const text = dialog.locator("textarea");
			await text.fill("合成サンプル");
			for (const useEscape of [true, false]) {
				await text.press("Escape");
				const back = dialog.getByRole("button", { name: "戻る", exact: true });
				await back.waitFor();
				if (useEscape) await page.keyboard.press("Escape");
				else await back.click();
				await back.waitFor({ state: "hidden" });
				assert(await text.evaluate((el) => document.activeElement === el));
				assert.equal(await text.inputValue(), "合成サンプル");
			}
			const register = dialog.getByRole("button", { name: "0件を登録" });
			await register.press("Escape");
			await dialog.getByRole("button", { name: "戻る", exact: true }).click();
			assert(await register.evaluate((el) => el === document.activeElement));
			await text.fill("");
		}
		await page
			.locator("input[type=file]")
			.setInputFiles({ name: `sample.${ext}`, mimeType, buffer });
		const send = button("送信して候補を確認");
		assert(await send.isDisabled());
		await page.getByLabel(/OpenAIに送信/).check();
		assert.equal(calls, index);
		consented = true;
		await send.click();
		const selection = page.getByLabel("確認して登録対象にする");
		await selection.waitFor();
		assert(!consented);
		assert(!(await selection.isChecked()));
		await selection.check();
		await button("1件を登録").click();
		if (index === 0) {
			await button("入力を残して編集を続ける").click();
			assert(!(await selection.isChecked()));
			await selection.check();
			await button("1件を登録").click();
		}
		if (index === 1) {
			await button("保存結果を再確認").waitFor();
			await page.keyboard.press("Escape");
			await dialog.getByRole("button", { name: "戻る", exact: true }).click();
			assert(
				await dialog.evaluate((el) => el.contains(document.activeElement)),
			);
			await button("保存結果を再確認").click();
		}
		await button("1件を取り込みました").waitFor();
		const stored = await db
			.prepare("SELECT version,data FROM terms")
			.first<{ version: number; data: string }>();
		assert(stored);
		const data = JSON.parse(stored.data);
		assert.equal(data.courseName, "別画面コース");
		assert.equal(stored.version, index + 2);
		assert.equal(writes, index + 2);
		assert.equal(calls, index + 1);
		assert.equal(data.subjects.length, index + 1);
		assert.equal(data.subjects.at(-1).name, name);
		if (index === 0) {
			await button(name).click();
			const remove = dialog.getByRole("button", { name: "削除", exact: true });
			await remove.press("Enter");
			await dialog.getByRole("button", { name: "戻る", exact: true }).click();
			assert(await remove.evaluate((el) => document.activeElement === el));
			await page.keyboard.press("Escape");
			await dialog.waitFor({ state: "hidden" });
			assert.equal(writes, 2);
		}
		console.log(mimeType, "registration verified");
	}
	const ledger = await db.prepare("SELECT amount,settled FROM ai_usage").all();
	assert.deepEqual(ledger.results, Array(3).fill({ amount: 18, settled: 1 }));
	const kv = await worker.getKVNamespace("IMPORT_METRICS");
	const { keys } = await kv.list();
	assert.equal(keys.length, 3);
	for (const key of keys) {
		assert(
			key.expiration &&
				Math.abs(key.expiration - Date.now() / 1000 - 2592000) < 120,
		);
		assert.deepEqual(await kv.get(key.name, "json"), [
			{
				kind: "subject",
				credits: 2,
				required: 4,
				scheduled: 6,
				limit: null,
				missingName: false,
			},
		]);
	}
} finally {
	await Promise.all([browser.close(), worker.dispose()]);
}
