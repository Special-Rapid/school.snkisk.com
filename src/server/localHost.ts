// The API middleware runs before Vite's own host checks.
export function isLocalHost(
	host: string | undefined,
	port: number | undefined,
) {
	if (!host || !port) return false;
	const suffix = port === 80 ? "" : `:${port}`;
	return ["127.0.0.1", "localhost"].some((name) => host === name + suffix);
}
