[日本語](README-ja.md)

# school.snkisk.com

school.snkisk.com is a web application designed to manage schooling hours and broadcast-viewing assignments for correspondence high schools.

## Development

The first increment covers the [initial assignment estimate](src/domain/calculation/README.md). There is no registration screen, storage or deployment yet.

With Node.js 24 and npm, run `npm ci --ignore-scripts` and then `npm run verify`. This checks formatting and lint rules with Biome, checks types, runs Vitest and compiles TypeScript into `dist/`. Run `npm test` for the calculation tests alone. The [workflow](.github/workflows/verify.yml) runs the same checks on pull requests targeting main and pushes to main.
