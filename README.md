[日本語](README-ja.md)

# school.snkisk.com

school.snkisk.com is a web application designed to manage schooling hours and broadcast-viewing assignments for correspondence high schools.

## Local prototype

Use one fictional subject to try the [initial assignment estimate](src/domain/calculation/README.md). The [local D1 API](src/server/README.md) stores one record in `.wrangler/local` on this computer. There is no authentication or public deployment. Keep the server on loopback and use invented data only.

1. With Node.js 24 and npm, run `npm ci --ignore-scripts`.
2. Run `npm run dev` and open the printed local URL. Enter a subject, 10 required units and 7 scheduled units. The estimate should be 3 assignments. Save, reload, change the schedule to 8 and confirm the estimate drops to 2.
3. Run `npm run verify` for Biome, type checking, Vitest and a Vite client build. Use `npm test` for tests alone. The [workflow](.github/workflows/verify.yml) verifies pull requests to main and pushes to main.

The build in `dist/` contains only the client. Use the development server for storage.
