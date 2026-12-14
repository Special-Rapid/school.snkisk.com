import { getRequestListener } from "@hono/node-server";
import { Miniflare } from "miniflare";
import { defineConfig } from "vite";
import { localApi } from "./src/server/api.ts";
import { isLocalHost } from "./src/server/localHost.ts";
export default defineConfig({
	server: {
		cors: false,
		host: "127.0.0.1",
		fs: {
			deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.wrangler/**"],
		},
	},
	plugins: [
		{
			name: "local-subject",
			apply: (_, env) => env.command === "serve" && env.mode !== "test",
			async configureServer(server) {
				const runtime = new Miniflare({
					modules: true,
					script: "export default {}",
					d1Databases: ["DB"],
					d1Persist: ".wrangler/local",
				});
				server.httpServer?.once("close", () => void runtime.dispose());
				const api = await localApi(await runtime.getD1Database("DB"));
				const listener = getRequestListener(api.fetch);
				server.middlewares.use((req, res, next) => {
					if (req.url?.split("?")[0] !== "/api/subject") return next();
					if (!isLocalHost(req.headers.host, req.socket.localPort)) {
						res.writeHead(403).end();
						return;
					}
					return listener(req, res);
				});
			},
		},
	],
});
