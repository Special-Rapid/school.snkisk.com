/** Estimate before attendance adjustments, exemptions or school approval. */
export function initialAssignments(
	requiredUnits: number,
	scheduledUnits: number,
): number {
	for (const units of [requiredUnits, scheduledUnits]) {
		if (!Number.isSafeInteger(units) || units < 0) {
			throw new RangeError("Expected non-negative whole school units");
		}
	}
	return Math.max(0, requiredUnits - scheduledUnits);
}
