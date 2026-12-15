import {
	type Change,
	changeTerm,
	type Mutation,
	type Snapshot,
	snapshot,
} from "../domain/term";

let scope: string | undefined;
export function attachSession(value: string) {
	if (scope && scope !== value) throw Error("Reload required");
	scope = value;
}
export const headers = {
	"X-School-Local": "1",
	"Content-Type": "application/json",
};
const url = "/api/term";
async function request(init: RequestInit = {}) {
	const res = await fetch(url, {
		...init,
		headers: { ...headers, ...(scope ? { "X-School-Scope": scope } : {}) },
		signal: AbortSignal.timeout(8000),
	});
	if (res.status === 401 && scope)
		window.dispatchEvent(new Event("school-expired"));
	return res;
}
export async function readTerm(): Promise<Snapshot> {
	const res = await request();
	if (!res.ok) throw Error("Cannot load local term");
	return snapshot.parse(await res.json());
}

export interface Pending {
	request: Mutation;
	expected: Snapshot;
}

export function prepare(base: Snapshot, change: Change): Pending {
	const { version, id } = base;
	const requestId = crypto.randomUUID();
	return {
		request: { version, id, requestId, change },
		expected: {
			id,
			version: version + 1,
			requestId,
			data: changeTerm(base.data, change),
		},
	};
}
export type Result =
	| { state: "saved" | "conflict"; value: Snapshot }
	| { state: "failed"; message: string }
	| { state: "unknown"; pending: Pending };

function compare(pending: Pending, latest: Snapshot): Result {
	const { request, expected } = pending;
	if (
		latest.version === expected.version &&
		latest.requestId === request.requestId &&
		JSON.stringify(expected.data) === JSON.stringify(latest.data)
	)
		return { state: "saved", value: latest };
	if (latest.version === request.version)
		return {
			state: "failed",
			message:
				"保存を確認できませんでした。少し待ってから、もう一度お試しください。",
		};
	return { state: "conflict", value: latest };
}
export async function reconcile(pending: Pending): Promise<Result> {
	try {
		return compare(pending, await readTerm());
	} catch {
		return { state: "unknown", pending };
	}
}
export async function save(pending: Pending): Promise<Result> {
	try {
		const res = await request({
			method: "PUT",
			body: JSON.stringify(pending.request),
		});
		if (res.ok) return compare(pending, snapshot.parse(await res.json()));
		if (res.status === 422) {
			const { error } = await res.json();
			if (typeof error === "string") return { state: "failed", message: error };
		}
		if (res.status === 400)
			return {
				state: "failed",
				message: "入力内容とアプリのバージョンを確認してください。",
			};
	} catch {
		// The service may already have committed the update.
	}
	return reconcile(pending);
}
