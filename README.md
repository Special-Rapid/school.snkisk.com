[日本語](README-ja.md)

# school.snkisk.com

school.snkisk.com is a web application designed to manage schooling hours and broadcast-viewing assignments for correspondence high schools.

## Local prototype

Use the four Japanese-language views to check progress, schedule classes, record attendance and manage up to 100 fictional subjects for the second term of 2026. [Calculation rules](src/domain/calculation/README.md) cover the initial and provisional assignment estimates. The [local D1 API](src/server/README.md) stores the term in `.wrangler/local` on this computer. Before upgrading, stop the old server and back up that directory. The first start imports the old subject once and retains the original row. There is no authentication or public deployment. Keep the server on loopback and use invented data only.

1. With Node.js 24 and npm, run `npm ci --ignore-scripts`.
2. Run `npm run dev` and open the printed local URL. Open 科目 and choose 科目を追加 and enter a subject, 10 required units and 7 scheduled units. The estimate should be 3 assignments. Save, reload, change the schedule to 8 and confirm the estimate drops to 2. Add a second subject, then select its row to edit or delete it. Leave an unknown exemption limit blank. Zero means no exemptions.
3. In 予定, choose a calendar date to add a lesson. Use Japan time and enter school units separately. A confirmed class in your own course uses part of the schedule entered under 科目. Cancelling a class leaves that total unchanged. Check it if the school changes the timetable. The calendar and the all-dates list support up to 1,000 lessons.
4. In 出欠, select a confirmed class after it ends. Record full attendance, absence or partial attendance. Leave partial credit blank while awaiting a decision. Record zero explicitly when confirmed. Reset to 未確認 before changing the schedule or deleting a recorded class. A location correction keeps the existing record.
5. Open ホーム to review the totals and the next classes. Green shows actual progress and blue shows confirmed plans. Open a subject for its breakdown. The dashboard treats whole school units separately for each subject. Estimates exclude submissions and official decisions. Unknown exemption limits are flagged.
6. Run `npm run verify` for Biome, type checking, Vitest and a Vite client build. Use `npm test` for tests alone. The [workflow](.github/workflows/verify.yml) verifies pull requests to main and pushes to main.

The build in `dist/` contains only the client. Use the development server for storage.
