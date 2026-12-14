# Local term storage

This prototype is for a single fictional learner in one term on loopback only.
There is no authentication. Do not deploy this API or enter student records.

## Source of truth

One local D1 row holds the fixed term key, a monotonically increasing revision,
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
