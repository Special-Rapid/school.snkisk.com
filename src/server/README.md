# Local subject storage

One fictional learner, term and course share one fixed subject row in local D1. This is a loopback-only development tool. Never use real student records. The API has no authentication and must not be published.

A primary key prevents duplicate creates. Each edit changes the name and both unit counts in a single conditional update matching the expected version. Zero affected rows means conflict. A successful response follows the D1 write. After an uncertain result, read back the record and compare its version and values before another write. Keep the draft on conflicts. Estimates are derived, never stored.
