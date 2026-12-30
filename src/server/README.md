# Term storage

## Hosted app

The [Worker](worker.ts) serves the Vite build and [passkey API](live.ts) on a single HTTPS origin. Registration creates one account and its empty term in a D1 batch. Each challenge lasts five minutes and is single use. A verified sign-in rotates the session and the tab scope. One session per account lasts up to seven days. Logout revokes it. Account deletion removes all the owner's terms and registration together. A device may still list the old passkey. There is no email recovery.

The service derives the term key from the authenticated account. A tab presents its original session scope on term requests and account actions. A stale tab cannot save drafts under a different account. A write checks the active session again in the same statement as the revision. The local import never runs here.

Build with `npm run verify`. Copy [the example](../../wrangler.example.json) to an ignored `.wrangler/production.json`, prefix the entry point, assets and migrations paths with `../` and supply the dedicated D1 ID. Confirm the exact origin and binding before running Wrangler with `-c .wrangler/production.json`. Check `deploy --dry-run`, apply [migrations](../../migrations) to the target before deploying and verify the unauthenticated API and sign-in after deployment. On first deployment failure stop serving the new route if necessary and retain D1. For subsequent changes restore a compatible Worker version. Never point the local API at hosted data.

## Local development

Use one fictional learner on loopback. The unauthenticated development API must stay local.

One local D1 row holds each term key, a monotonically increasing revision,
the most recent mutation ID and a versioned JSON document. A term is a small
aggregate: one write can validate references and totals across subjects and
classes without a read-then-write race. This deliberately trades independent
writes across tabs for a single conflict boundary. Never store derived counts.

On first use, read the legacy single-subject row, validate it and insert the
new term only if its key is absent. Retain the old row for recovery. An empty
subject list is still a migrated term. Read or format errors must stop the
load, never replace data. Stop the old server before upgrading. The old client
cannot modify this API. Reverting code alone does not export newer edits to
the old format; keep a copy of the local database before switching versions.

## Write protocol

Each request carries one change, its base revision and a fresh request ID.
Validate against that revision and atomically replace the document only if
the revision is still current. Only the returned committed row confirms success.
On a lost response, read back and compare revision, ID and expected content.
Do not replay an old write against a new revision. If another write won,
preserve the draft, show the current record and require a fresh user decision.
A failed reconciliation must remain visible until a successful read.

## Schedule invariants

Keep at most 100 subjects and 1,000 lessons in this local term. Subject IDs
and normalized names are unique. A lesson always references an existing
subject. Refuse deletion while any lesson, even a cancelled one, refers to it.
The sum of confirmed lessons in the learner's own course cannot exceed that
subject's declared schedule. Editing either side checks the same invariant.
Cancelling releases the slot but leaves the declared total for manual review.
A tentative lesson can overlap another course while the learner is deciding.
Confirmed lessons cannot overlap. A second copy of a slot for the same
subject and course is rejected even if the original was cancelled. Units
are positive whole school units entered separately from Japan local times.

## Attendance invariants

Store at most one attendance record per confirmed lesson. An absent record
means unconfirmed. The server checks the end of class in Japan time before
accepting attendance. Full attendance credits all units and absence credits
zero. For partial attendance, a null credit is pending and zero is an
explicit result. Either can be corrected later. Only a location correction
is allowed on a recorded lesson. Clear attendance explicitly before moving,
cancelling or deleting the lesson. The same revision check covers each edit.

## Coursework

A missing work list in a legacy document defaults to empty. Each subject has at most one cumulative record. Reset all three counts to zero to remove it before deleting a subject. Attendance corrections leave these counts intact.

## In-app reminders

The optional term field `reminderMinutes` uses the same conditional write
as attendance. Missing or zero means the lesson end, 15 and 60 are delays
in minutes and -1 disables reminders. Reload older tabs after upgrading.
Retain this field in the reader when rolling back UI features. Earlier strict
readers cannot open documents with the setting. Snoozes last only until
reload, a setting change or sign-out.

## Term selection and history

Each document uses an academic year from 2000 through 2099 and a spring or
fall semester. The URL selects one term for the document lifetime. Changing
it loads a new page. The request header, mutation ID field for the term
and returned snapshot must agree. Reconciliation uses the original term.
A write without a term header fails before commit. Reload pre-upgrade tabs.
Old reads default to 2026-fall, the only term eligible for local seed import.
A new semester reads as empty until the first conditional insert wins.
The database key includes the authenticated owner. Account deletion targets
all keys with that account prefix in the same batch as registration deletion.

Optional credits are positive integers independent of lesson units. A course
name labels the term without changing the classification of past classes.
Each committed revision includes a bounded history of operation types and
version numbers, without old field values. No history is invented for legacy
records. Preserve the expanded reader and deletion scope during rollback.

## Document import

Apply migrations through 0003 before enabling extraction. Set the shared
whole-dollar monthly limit in the Worker variable `AI_MONTHLY_USD`. Store
`OPENAI_API_KEY` only as a Worker secret. Check the pinned model, standard USD
rates, context and output limits against [pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)
before setting `AI_ENABLED` to `1`. Disable with `0` if pricing or routing changes.
Leave the ledger and the reader for import history in place during rollback.

Each new request reserves the maximum estimated cost against one UTC calendar
month across accounts. D1 checks the active session, balance and request ID in
one insert. New admissions pause for the final two minutes of each UTC month.
Budget all inputs as cache writes. Up to 272,000 input tokens use USD 0.125/M input and 0.50/M output. Above that threshold use USD 0.25/M and 0.75/M for the entire request. The existing reservation covers even the full 1,050,000-token context at these rates with the configured output cap. Round up to microdollars. Unknown
outcomes retain the reservation. Explicit pre-inference rejections release their
reservation. The same insert checks unresolved attempts by account or
network address for the current UTC month. Two pause admission for ten minutes,
three or four for one day, and five or more for one week from the latest attempt.
Six unsettled attempts across the service within ten minutes pause admission
until fewer remain in that window. Legacy rows without timestamps still count
toward spending but do not trigger cooldowns. A retry requires a new explicit
submission and a new request ID. Store only bounded outcome categories, never
provider error text or source documents. Settlement clears both tags and keeps the random request
ID, month, amount and settlement flag. Rotating the signing key resets matching
but cannot reset the service budget. Shared networks can be affected. It is an admission guard, not an invoice.

The Worker requests structured output with storage disabled. Originals stay
out of application storage. Provider abuse monitoring may still retain data.
Review and correct candidates before selecting them. Changes go through the
same term validation and conditional update as a single manual edit.

### Import quality

Run `npm run verify` to build the client, then install Chromium with
`npx --no-install playwright install --with-deps chromium` and run
`npm run qa:import`. The test uses synthetic PDF, PNG and JPEG files, a mock
provider and ephemeral Miniflare storage. It checks consent, candidate review,
conflict recovery, lost acknowledgements, settlement and metric expiry settings.
It does not measure recognition accuracy or exercise production accounts.

Every supported source uses the same AI request. The provider schema separates
enrollment totals from individual events. Unknown numbers are null and remain
blank for review. The original pasted text remains in the editor until all
candidates are removed or the editor closes.

Bind a dedicated private Workers KV namespace as `IMPORT_METRICS`. Only
authorized Cloudflare administrators should have KV access. The app exposes no
read route. After the notice is shown, each validated, nonempty AI response
generates a random key independent of the account and usage ledger. Each
summary contains only a fixed kind, bounded academic numbers and missing-field
indicators. Null means missing. Out-of-range numbers are replaced by a marker.
No source, names, locations, dates, times, identifiers or provider messages
are copied. Values expire 30 days after extraction. The app does not retry a
failed metrics write or alter budget settlement because of it.
