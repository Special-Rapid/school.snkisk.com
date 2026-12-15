import {
	academicTerm,
	type Change,
	type Mutation,
	revise,
	type Snapshot,
	snapshot,
	termId,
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
const selected = academicTerm.safeParse(
	typeof window === "undefined"
		? termId
		: new URLSearchParams(window.location.search).get("term"),
);
export const activeTerm = selected.success ? selected.data : termId;
const url = "/api/term";
export async function request(id: string, init: RequestInit = {}, path = url) {
	const res = await fetch(path, {
		...init,
		headers: {
			...headers,
			"X-School-Term": id,
			...(scope ? { "X-School-Scope": scope } : {}),
		},
		signal: AbortSignal.timeout(path === "/api/import" ? 75000 : 8000),
	});
	if (res.status === 401 && scope)
		window.dispatchEvent(new Event("school-expired"));
	return res;
}
export async function readTerm(id = activeTerm): Promise<Snapshot> {
	const res = await request(id);
	if (!res.ok) throw Error("Cannot load local term");
	const value = snapshot.parse(await res.json());
	if (value.id !== id) throw Error("Unexpected term");
	return value;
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
			data: revise(base, change),
		},
	};
}
export type Result =
	| { state: "saved" | "conflict"; value: Snapshot }
	| { state: "failed"; message: string }
	| { state: "unknown"; pending: Pending };

function compare(pending: Pending, latest: Snapshot): Result {
	const { request, expected } = pending;
	if (latest.id !== request.id) return { state: "unknown", pending };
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
		return compare(pending, await readTerm(pending.request.id));
	} catch {
		return { state: "unknown", pending };
	}
}
export async function save(pending: Pending): Promise<Result> {
	try {
		const res = await request(pending.request.id, {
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
