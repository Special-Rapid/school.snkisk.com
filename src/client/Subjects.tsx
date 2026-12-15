import { BookOpen, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { initialAssignments } from "../domain/calculation/initialAssignments";
import { parseUnits, type Subject, subject } from "../domain/subject";
import { type EditorProps, RecordDialog } from "./RecordDialog";
import s from "./subject.module.css";

const fields = {
	name: { label: "科目名", placeholder: "例：体育B" },
	credits: { label: "単位数（任意）", placeholder: "未設定" },
	requiredUnits: { label: "必要スクーリング時間", placeholder: "例：10" },
	scheduledUnits: { label: "自コースの実施時間", placeholder: "例：7" },
	exemptionLimit: {
		label: "放送視聴の免除上限（任意）",
		placeholder: "未設定",
	},
};
type Key = keyof typeof fields;
const keys = Object.keys(fields) as Key[];
function values(record?: Subject) {
	return {
		name: record?.name ?? "",
		credits: String(record?.credits ?? ""),
		requiredUnits: String(record?.requiredUnits ?? ""),
		scheduledUnits: String(record?.scheduledUnits ?? ""),
		exemptionLimit: String(record?.exemptionLimit ?? ""),
	};
}
export function SubjectEditor({
	record,
	...props
}: EditorProps & { record?: Subject }) {
	const [id] = useState(() => record?.id ?? crypto.randomUUID());
	const [draft, setDraft] = useState(() => values(record));
	const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
	const result = subject.safeParse({
		id,
		name: draft.name,
		...(draft.credits.trim() ? { credits: parseUnits(draft.credits) } : {}),
		requiredUnits: parseUnits(draft.requiredUnits),
		scheduledUnits: parseUnits(draft.scheduledUnits),
		exemptionLimit: draft.exemptionLimit.trim()
			? parseUnits(draft.exemptionLimit)
			: null,
	});
	const invalid = (key: Key) =>
		result.error?.issues.some((i) => i.path[0] === key);
	const dirty = keys.some((key) => draft[key] !== values(record)[key]);
	return (
		<RecordDialog
			{...props}
			title={record ? "科目を編集" : "科目を追加"}
			dirty={dirty}
			action={
				result.data
					? { kind: record ? "editSubject" : "addSubject", value: result.data }
					: undefined
			}
			deletion={
				record
					? {
							action: { kind: "removeSubject", id },
							blocked: props.base.data.work.some((x) => x.subjectId === id)
								? "課題の記録がある科目は削除できません。"
								: props.base.data.lessons.some((x) => x.subjectId === id)
									? "予定がある科目は削除できません。中止した予定も対象です。"
									: undefined,
							label: `「${record.name}」を削除しますか？ この操作は取り消せません。`,
						}
					: undefined
			}
			onInvalid={() => {
				setTouched({
					name: true,
					credits: true,
					requiredUnits: true,
					scheduledUnits: true,
					exemptionLimit: true,
				});
				document.getElementById(keys.find(invalid) ?? "name")?.focus();
			}}
			conflictDescription={(latest) => {
				if (!record) return "科目一覧を更新してから追加できます。";
				const saved = latest.data.subjects.find((s) => s.id === id);
				return saved
					? `保存済み　${saved.name} ／ 単位数 ${saved.credits ?? "未設定"}・必要 ${saved.requiredUnits}・実施 ${saved.scheduledUnits}・免除上限 ${saved.exemptionLimit ?? "未設定"}`
					: null;
			}}
			submitLabel={record ? "変更を保存" : "科目を保存"}
		>
			<div className={s.columns}>
				<section className={s.inputs}>
					<h3>
						<BookOpen size={20} />
						科目情報
					</h3>
					{keys.map((key) => {
						const show = Boolean(touched[key] && invalid(key));
						return (
							<div key={key} className={s.field}>
								<label htmlFor={key}>{fields[key].label}</label>
								<div className={s.control}>
									<input
										id={key}
										required={key !== "credits" && key !== "exemptionLimit"}
										inputMode={key === "name" ? "text" : "numeric"}
										value={draft[key]}
										placeholder={fields[key].placeholder}
										aria-invalid={show}
										aria-describedby={show ? `${key}-error` : undefined}
										onChange={(e) => {
											setDraft({ ...draft, [key]: e.target.value });
											setTouched({ ...touched, [key]: true });
										}}
										onBlur={() => setTouched((v) => ({ ...v, [key]: true }))}
									/>
									{key !== "name" && (
										<span>{key === "credits" ? "単位" : "単位時間"}</span>
									)}
								</div>
								<div id={`${key}-error`} role="alert" className={s.error}>
									{show &&
										(key === "name"
											? "科目名を1〜100文字で入力してください。"
											: key === "credits"
												? "1以上の整数を入力してください。"
												: key === "exemptionLimit"
													? "必要時間以下の0以上の整数を入力してください。"
													: "0以上の整数を入力してください。")}
								</div>
							</div>
						);
					})}
				</section>
				<Estimate data={result.data} />
			</div>
		</RecordDialog>
	);
}
function Estimate({ data }: { data?: Subject }) {
	const count =
		data && initialAssignments(data.requiredUnits, data.scheduledUnits);
	const pct = data?.requiredUnits
		? Math.min(100, (data.scheduledUnits / data.requiredUnits) * 100)
		: 0;
	return (
		<section className={s.estimate}>
			<h3>放送視聴課題</h3>
			<div className={s.total} aria-live="polite" aria-atomic="true">
				<div>初期課題数</div>
				<strong>{count ?? "—"}</strong> 枚
			</div>
			<div className={s.track} aria-hidden="true">
				<div style={{ width: `${pct}%` }} />
			</div>
			<dl>
				<div>
					<dt>自コースの実施時間</dt>
					<dd>{data?.scheduledUnits ?? "—"} 単位時間</dd>
				</div>
				<div>
					<dt>不足時間</dt>
					<dd>{count ?? "—"} 単位時間</dd>
				</div>
			</dl>
			<p>
				{data
					? "出欠や免除上限を反映する前の試算です。"
					: "科目名と時間を入力すると、初期課題数を試算します。"}
			</p>
		</section>
	);
}
export function SubjectList({
	subjects,
	edit,
}: {
	subjects: Subject[];
	edit: (record?: Subject) => void;
}) {
	return (
		<>
			<div className={s.title}>
				<h1>履修科目</h1>
				<button type="button" className={s.save} onClick={() => edit()}>
					<Plus size={18} />
					科目を追加
				</button>
			</div>
			{subjects.length === 0 ? (
				<div className={s.empty}>
					<BookOpen size={28} />
					<h2>最初の科目を登録しましょう</h2>
					<p>必要時間と自コースの実施時間から、初期課題数を試算します。</p>
				</div>
			) : (
				<div className={s.panel}>
					{subjects.map((record) => (
						<button
							type="button"
							key={record.id}
							className={s.subjectRow}
							onClick={() => edit(record)}
						>
							<span>
								<strong>{record.name}</strong>
								<small>
									{record.credits && `${record.credits}単位・`}必要{" "}
									{record.requiredUnits}・実施 {record.scheduledUnits} 単位時間
								</small>
							</span>
							<span className={s.count}>
								初期課題{" "}
								{initialAssignments(
									record.requiredUnits,
									record.scheduledUnits,
								)}{" "}
								枚
							</span>
							<ChevronRight size={18} />
						</button>
					))}
				</div>
			)}
		</>
	);
}
