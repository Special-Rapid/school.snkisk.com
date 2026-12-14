import { Save, Trash2, X } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { type Change, InvalidChange, type Snapshot } from "../domain/term";
import { prepare, type Result, reconcile, save } from "./storage";
import s from "./subject.module.css";

export type EditorProps = {
	base: Snapshot;
	onClose: (snapshot?: Snapshot, change?: Change) => void;
	onRefresh: (snapshot: Snapshot) => void;
};

type Props = EditorProps & {
	title: string;
	children: ReactNode;
	dirty: boolean;
	action?: Change;
	deletion?: { action: Change; label: string; blocked?: string };
	onInvalid: () => void;
	conflictDescription: (value: Snapshot) => string | null;
	submitLabel: string;
	compact?: boolean;
	disableUnchanged?: boolean;
	canResume?: (latest: Snapshot) => boolean;
};

export function RecordDialog({
	base,
	title,
	children,
	dirty,
	action,
	deletion,
	onClose,
	onRefresh,
	onInvalid,
	conflictDescription,
	submitLabel,
	compact,
	disableUnchanged,
	canResume,
}: Props) {
	const dialog = useRef<HTMLDialogElement>(null);
	const prompt = useRef<HTMLDivElement>(null);
	const lock = useRef(false);
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<Result>();
	const [confirm, setConfirm] = useState<"delete" | "discard">();
	const uncertain = result?.state === "unknown";
	const latest = result?.state === "conflict" ? result.value : undefined;
	const blocked = Boolean(uncertain || latest || confirm);
	useLayoutEffect(() => {
		const el = dialog.current;
		el?.showModal();
		return () => {
			el?.close();
			requestAnimationFrame(() => {
				if (document.activeElement === document.body)
					document.querySelector("main")?.focus({ preventScroll: true });
			});
		};
	}, []);
	useEffect(() => {
		if (!dirty && !busy && !uncertain) return;
		function guard(e: BeforeUnloadEvent) {
			e.preventDefault();
			e.returnValue = true;
		}
		window.addEventListener("beforeunload", guard);
		return () => window.removeEventListener("beforeunload", guard);
	}, [dirty, busy, uncertain]);
	useEffect(() => {
		if (confirm || result) prompt.current?.focus();
	}, [confirm, result]);
	function exit() {
		if (lock.current) return;
		if (confirm) {
			setConfirm(undefined);
			return;
		}
		if (dirty || uncertain) setConfirm("discard");
		else onClose(latest);
	}
	async function submit() {
		if (lock.current || latest || confirm === "discard") return;
		const target = confirm === "delete" ? deletion?.action : action;
		if (!uncertain && !target) {
			onInvalid();
			return;
		}
		lock.current = true;
		setBusy(true);
		try {
			const pending = uncertain
				? result.pending
				: target
					? prepare(base, target)
					: null;
			if (!pending) return;
			const response = await (uncertain ? reconcile(pending) : save(pending));
			if (response.state === "saved")
				onClose(response.value, pending.request.change);
			else setResult(response);
		} catch (error) {
			setResult({
				state: "failed",
				message:
					error instanceof InvalidChange
						? error.message
						: "入力内容を確認してください。",
			});
		} finally {
			setConfirm(undefined);
			lock.current = false;
			setBusy(false);
		}
	}
	const saved = latest ? conflictDescription(latest) : null;
	return (
		<dialog
			ref={dialog}
			className={compact ? s.compact : undefined}
			aria-labelledby="editor-title"
			onCancel={(e) => {
				e.preventDefault();
				exit();
			}}
		>
			<div className={s.editorHeading}>
				<h2 id="editor-title">{title}</h2>
				<span role="status">
					{busy
						? "処理中…"
						: uncertain
							? "保存結果未確認"
							: latest
								? "競合あり"
								: dirty
									? "未保存"
									: ""}
				</span>
				<button
					type="button"
					aria-label="閉じる"
					className={s.icon}
					disabled={busy}
					onClick={exit}
				>
					<X size={20} />
				</button>
			</div>
			<form
				noValidate
				onSubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				<fieldset
					disabled={busy || blocked}
					onChange={() => setResult(undefined)}
				>
					{children}
				</fieldset>
				{(confirm || result) && (
					<div className={s.feedback} ref={prompt} tabIndex={-1}>
						{confirm ? (
							<>
								<p>
									{confirm === "delete"
										? deletion?.label
										: uncertain
											? "保存結果を確認せずに閉じますか？"
											: "保存せずに入力を破棄しますか？"}
								</p>
								<div className={s.buttons}>
									<button
										type="button"
										disabled={busy}
										onClick={() => setConfirm(undefined)}
									>
										戻る
									</button>
									{confirm === "delete" ? (
										<button className={s.danger} type="submit" disabled={busy}>
											削除する
										</button>
									) : (
										<button
											className={s.danger}
											type="button"
											onClick={() => onClose(latest)}
										>
											閉じる
										</button>
									)}
								</div>
							</>
						) : latest ? (
							<>
								<p role="alert">
									別の画面で更新されました。入力内容は残っています。
								</p>
								<p>{saved ?? "編集中の項目は削除されました。"}</p>
								<div className={s.buttons}>
									<button type="button" onClick={() => onClose(latest)}>
										最新の一覧に戻る
									</button>
									{saved && latest && (canResume?.(latest) ?? true) && (
										<button
											type="button"
											onClick={() => {
												onRefresh(latest);
												setResult(undefined);
											}}
										>
											入力を残して編集を続ける
										</button>
									)}
								</div>
							</>
						) : uncertain ? (
							<>
								<p role="alert">
									保存結果が未確認です。接続を確認してから再確認してください。
								</p>
								<button type="submit" disabled={busy}>
									保存結果を再確認
								</button>
							</>
						) : result?.state === "failed" ? (
							<p role="alert">{result.message}</p>
						) : null}
					</div>
				)}
				{!blocked && (
					<div className={s.actions}>
						{deletion &&
							(deletion.blocked ? (
								<p>{deletion.blocked}</p>
							) : (
								<button
									className={s.remove}
									type="button"
									disabled={busy}
									onClick={() => setConfirm("delete")}
								>
									<Trash2 size={17} />
									削除
								</button>
							))}
						<button
							type="submit"
							className={s.save}
							disabled={busy || (!dirty && (!!deletion || !!disableUnchanged))}
						>
							<Save size={18} />
							{busy ? "保存中…" : submitLabel}
						</button>
					</div>
				)}
			</form>
		</dialog>
	);
}
