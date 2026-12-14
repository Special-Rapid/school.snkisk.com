import { type Subject, subject } from "../domain/subject";

const headers = { "X-School-Local": "1", "Content-Type": "application/json" };
export async function readSubject() {
	const res = await fetch("/api/subject", {
		headers,
		signal: AbortSignal.timeout(8000),
	});
	if (!res.ok) throw Error("Cannot load subject");
	return subject.nullable().parse(await res.json());
}
export function sameData(a: Subject, b: Subject) {
	return (
		a.name === b.name &&
		a.requiredUnits === b.requiredUnits &&
		a.scheduledUnits === b.scheduledUnits
	);
}
export async function saveSubject(input: Subject) {
	try {
		const res = await fetch("/api/subject", {
			headers,
			method: "PUT",
			body: JSON.stringify(input),
			signal: AbortSignal.timeout(8000),
		});
		if (res.ok)
			return {
				state: "saved",
				value: subject.parse(await res.json()),
			} as const;
	} catch {
		// A lost response may follow a committed write. Read before offering a retry.
	}
	const latest = await readSubject();
	if (latest && latest.version === input.version + 1 && sameData(latest, input))
		return { state: "saved", value: latest } as const;
	if (latest && latest.version !== input.version)
		return { state: "conflict", value: latest } as const;
	return { state: "failed" } as const;
}
