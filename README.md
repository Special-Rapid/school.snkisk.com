[日本語](README-ja.md)

# school.snkisk.com

school.snkisk.com is a web application designed to manage schooling hours and broadcast-viewing assignments for correspondence high schools.

## [Hosted app](https://school.snkisk.com)

Choose 初めての方は新規登録 to save a passkey. Use that passkey to sign in again. No email is required. Losing the passkey means losing access permanently. Registering again creates a separate account. Sessions last up to seven days and a new sign-in ends the previous session. Records are stored per account. Avoid names and student IDs. Use アカウントを削除 in the footer to delete the account and its records across all terms. Estimates do not guarantee school credit.

## Local prototype

Use the six Japanese-language views to check progress, schedule classes, record attendance and manage up to 100 fictional subjects per term. The year link opens 学期と設定. Choose a school year (2000–2099) and first or second term, edit the course and review the last 30 operations. The URL selects the term and defaults to the second term of 2026. New terms start empty. Optional credits are separate from attendance units. [Calculation rules](src/domain/calculation/README.md) cover the initial and provisional assignment estimates. The [local D1 API](src/server/README.md) stores the term in `.wrangler/local` on this computer. Before upgrading, stop the old server and back up that directory. The first start imports the old subject once and retains the original row. Local development skips authentication and never syncs with the hosted app. Keep the server on loopback and use invented data only.

1. With Node.js 24 and npm, run `npm ci --ignore-scripts`.
2. Run `npm run dev` and open the printed local URL. Open 科目 and choose 科目を追加 and enter a subject, 10 required units and 7 scheduled units. The estimate should be 3 assignments. Save, reload, change the schedule to 8 and confirm the estimate drops to 2. Add a second subject, then select its row to edit or delete it. Leave an unknown exemption limit blank. Zero means no exemptions.
3. In 予定, choose a calendar date to add a lesson. Use Japan time and enter school units separately. A confirmed class in your own course uses part of the schedule entered under 科目. Cancelling a class leaves that total unchanged. Check it if the school changes the timetable. The calendar and the all-dates list support up to 1,000 lessons.
4. In 出欠, select a confirmed class after it ends. Record full attendance, absence or partial attendance. Leave partial credit blank while awaiting a decision. Record zero explicitly when confirmed. Reset to 未確認 before changing the schedule or deleting a recorded class. A location correction keeps the existing record.
5. Open ホーム to review the totals and the next classes. Green shows actual progress and blue shows confirmed plans. Open a subject for its breakdown. The dashboard treats whole school units separately for each subject. Unknown exemption limits are flagged.
6. In 課題, select a subject and enter cumulative completed, submitted and recognized counts. For 3 required, 3 completed, 2 submitted and 1 recognized, one remains to submit and one awaits recognition. Check the adjusted shortfall on ホーム.
7. In 試算, set a total assignment target, expected absences, planned submissions and extra attendance outside the confirmed schedule. Adjust the estimate and edit or copy the suggested note to a teacher. The app does not send messages or save scenarios.
8. Use 通知設定 in the footer to change the in-app reminder for unrecorded attendance. Choose the lesson end, 15 or 60 minutes later, or off. A 30-minute snooze lasts only in the current page.
9. Run `npm run verify` for Biome, type checking, Vitest and a Vite client build. Use `npm test` for tests alone. The [workflow](.github/workflows/verify.yml) verifies pull requests to main and pushes to main.

The build in `dist/` contains only the client. Use the development server for storage.
