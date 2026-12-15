import type { SubjectProgress } from "./progress.ts";

type Scenario = {
	missed: number;
	extra: number;
	target: number;
	submissions?: number;
};
export function plan(
	row: SubjectProgress,
	{ missed, extra, target, submissions = 0 }: Scenario,
) {
	const {
		subject: { requiredUnits, exemptionLimit },
		future,
		attended,
	} = row;
	const maximum = exemptionLimit ?? requiredUnits;
	const issues: Partial<Record<keyof Scenario, string>> = {};
	const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
	if (!valid(missed) || missed > future)
		issues.missed = `0〜${future}の整数で入力してください。`;
	if (!valid(extra) || !Number.isSafeInteger(attended + future + extra))
		issues.extra = "0以上で、合計が大きくなりすぎない整数を入力してください。";
	if (!valid(target) || target > maximum)
		issues.target = `0〜${maximum}の整数で入力してください。`;
	if (!valid(submissions) || !Number.isSafeInteger(row.submitted + submissions))
		issues.submissions = "0以上の整数で入力してください。";
	if (Object.keys(issues).length) return { issues };
	const expected = attended + (future - missed) + extra;
	const gap = Math.max(0, requiredUnits - expected);
	const additional = Math.max(0, gap - target);
	const credit = Math.min(gap, maximum);
	return {
		issues,
		result: {
			expected,
			additional,
			credit,
			minimum: exemptionLimit === null ? null : gap - credit,
			remaining: Math.max(
				0,
				Math.min(target, gap) - row.submitted - submissions,
			),
			currentRemaining: Math.max(0, credit - row.submitted - submissions),
		},
	};
}

export function consultation(subject: string, units: number) {
	return `先生、お世話になっております。\n「${subject}」のスクーリングについてご相談です。\n現在の出席計画では、あと${units}単位時間の出席が必要になりそうです。別コースで参加できる授業があれば、日程と申込方法を教えていただけますか。\nよろしくお願いいたします。`;
}
