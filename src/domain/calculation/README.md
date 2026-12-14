# Initial assignment estimate

Use whole school units for one subject. Subtract scheduled units in the student's own course from required units, with a floor of zero. The prototype assumes one assignment per missing unit. For a fictional subject requiring 10 units with 7 scheduled, the estimate is 3.

Both inputs must be non-negative safe integers. Unsupported values, including fractional units, raise a RangeError until a rounding rule is confirmed. This estimate precedes attendance changes, credit limits and recognition by the school. Keep those decisions separate from the initial estimate.

The [tests](initialAssignments.test.ts) use invented numbers only. Run `npm test` at the repository root.
