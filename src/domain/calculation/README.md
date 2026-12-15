# Initial assignment estimate

Use whole school units for one subject. Subtract scheduled units in the student's own course from required units, with a floor of zero. The prototype assumes one assignment per missing unit. For a fictional subject requiring 10 units with 7 scheduled, the estimate is 3.

Both inputs must be non-negative safe integers. Unsupported values, including fractional units, raise a RangeError until a rounding rule is confirmed. This estimate precedes attendance changes, credit limits and recognition by the school. Keep those decisions separate from the initial estimate.

The [tests](initialAssignments.test.ts) use invented numbers only. Run `npm test` at the repository root.

## Term dashboard

[Progress](progress.ts) is computed from the saved term on every change and
at Japan-time minute boundaries. The term is a single manually chosen set
of classes. Calendar months do not determine membership. A lesson ending
this minute can be marked. An ongoing lesson is shown separately. An
unconfirmed mark or a partial attendance awaiting a credit decision gives
neither earned units nor a known absence.

For each subject, let R be required units, S the full schedule for the
learner's own course, A credited attendance across both courses, F future
confirmed units and M the optional exemption limit. Only actual marks
change A. The progress bar fills up to R, with remaining room for confirmed
plans. Sum the capped values per subject to keep a surplus from hiding a
shortfall elsewhere. Retain the raw attendance total too.

- The provisional assignment gap is `max(0, R - S + missed own units - earned other-course units)`. A partial own-course mark contributes only its uncredited part to missed units. The estimate assumes the rest of S will count. It can change as attendance is confirmed or S is revised.
- For a known M, at most M assignments can cover the gap. Show additional attendance separately. Unknown M leaves the uncapped estimate visible and extra attendance undetermined. Zero means no exemption. Aggregate extra attendance includes only subjects with a known limit.
- Current shortfall is `max(0, R - A)`. After attending all registered future classes it is `max(0, R - A - F)`. For a known limit, subtract M from each shortfall with a floor of zero to estimate the extra attendance. The possible absence margin is capped at F and assumes all allowed exemptions.
- The two forecasts can differ when the calendar is incomplete, a class is ongoing, attendance has yet to be determined or a future class is in another course. No submission, exemption or official credit is inferred from an estimate.

Run `npm test` for the [term examples and boundary cases](progress.test.ts).

## Coursework

Record cumulative counts with 0 ≤ recognized ≤ submitted ≤ completed.
Remaining submissions are the capped provisional estimate minus submitted,
floored at zero. Submitted minus recognized is still awaiting a decision.
Subtract only recognized units from the actual shortfall, capped by the
known exemption limit and the subject's shortfall. With no limit set, use
the entered recognition and flag the unknown limit. Preserve excess counts
when the estimate falls. Never transfer them to another subject. Sum only
after calculating each subject. See [worked cases](../work.test.ts).

## Attendance planning

The [planner](plan.ts) adds only previously unscheduled units to A + F and
subtracts hypothetical absences from F. A target is a total for the term,
including already recognized work. Additional attendance is the positive
part of R minus forecast attendance minus target. Separately subtract
submitted and planned submissions from estimated counts, floored at zero.
Neither submission grants attendance. An unknown M makes the calculation
provisional. Scenarios and editable consultation text stay in memory.
