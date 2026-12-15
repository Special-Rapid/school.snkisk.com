import {
	startAuthentication,
	startRegistration,
} from "@simplewebauthn/browser";
import { KeyRound, LogOut } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import g from "./gate.module.css";
import { attachSession, headers } from "./storage";

const expired = "school-expired";
function notify() {
	const channel = new BroadcastChannel("school-session");
	channel.postMessage("changed");
	channel.close();
}
async function auth(path: string, data: unknown = {}) {
	const res = await fetch(`/api/auth/${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify(data),
		signal: AbortSignal.timeout(20000),
	});
	if (res.status === 429) throw Error("rate");
	if (!res.ok) throw Error("auth");
	return res.json();
}
function Welcome() {
	const [busy, setBusy] = useState(false),
		[error, setError] = useState("");
	async function enter(mode: "register" | "login") {
		if (busy) return;
		if (!window.PublicKeyCredential) {
			setError("パスキーに対応したブラウザーで開いてください。");
			return;
		}
		setBusy(true);
		setError("");
		try {
			const optionsJSON = await auth(`${mode}/options`);
			const response =
				mode === "register"
					? await startRegistration({ optionsJSON })
					: await startAuthentication({ optionsJSON });
			await auth(`${mode}/verify`, response);
			notify();
			history.replaceState(
				null,
				"",
				`${location.pathname + location.search}#home`,
			);
			location.reload();
		} catch (e) {
			setBusy(false);
			setError(
				e instanceof Error && e.message === "rate"
					? "操作が続いたため、1分ほど待ってください。"
					: mode === "login"
						? "ログインできませんでした。登録したパスキーを選び、もう一度お試しください。"
						: "登録を完了できませんでした。端末のパスキー設定を確認してください。",
			);
		}
	}
	return (
		<main className={g.welcome}>
			<div className={g.brand}>
				<img width="42" height="42" src="/mark.svg" alt="" />
				Schooling Manager
			</div>
			<h1>
				スクーリングの予定と
				<br />
				出席状況を確認
			</h1>
			<p>
				出欠を記録すると、科目ごとの不足時間と放送視聴課題の枚数を試算できます。
			</p>
			<button
				type="button"
				className={g.primary}
				disabled={busy}
				onClick={() => enter("login")}
			>
				<KeyRound size={19} />
				パスキーでログイン
			</button>
			<button type="button" disabled={busy} onClick={() => enter("register")}>
				初めての方は新規登録
			</button>
			<div role="alert">{error}</div>
			<h2>登録前にご確認ください</h2>
			<p>
				メールアドレスは不要です。保存したパスキーを失うと復旧できません。同期できる保管先を選んでください。新規登録すると別のアカウントになります。
			</p>
			<details>
				<summary>保存する情報と削除方法</summary>
				<p>
					ログインに使う公開鍵と識別子、入力した所属コース・科目・授業・出欠・課題の記録と変更履歴をCloudflare上に保存し、本人確認と学習状況の表示に使います。端末の生体情報は受け取りません。氏名や学籍番号は入力しないでください。
				</p>
				<p>
					ログインは最長7日間です。別の端末でログインすると前のセッションは終了します。画面下の「アカウントを削除」から記録と登録を削除できます。端末のパスキーは端末側で削除してください。
				</p>
			</details>
		</main>
	);
}
function ConnectionLost({ retry }: { retry: () => Promise<void> }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(false);
	useLayoutEffect(() => {
		const el = dialog.current;
		el?.showModal();
		return () => el?.close();
	}, []);
	return (
		<dialog
			ref={dialog}
			className={g.retry}
			aria-labelledby="connection"
			onCancel={(e) => e.preventDefault()}
		>
			<h2 id="connection">接続を確認できませんでした</h2>
			<p>
				入力内容はこの画面に残っています。ページを閉じずに、接続が戻ったらもう一度お試しください。
			</p>
			<button
				type="button"
				disabled={busy}
				onClick={async () => {
					setBusy(true);
					await retry();
					setBusy(false);
				}}
			>
				{busy ? "確認中…" : "接続を再確認"}
			</button>
		</dialog>
	);
}
type Session = { scope: string; expires: number };
export function Gate({ children }: { children: (scope: string) => ReactNode }) {
	const [status, setStatus] = useState<
		Session | "loading" | "login" | "error" | "expired"
	>("loading");
	const [retry, setRetry] = useState<(() => Promise<void>) | null>(null);
	useLayoutEffect(() => {
		if (status !== "loading" || retry) document.body.hidden = false;
	}, [status, retry]);
	useEffect(() => {
		let active = true,
			timer = 0,
			session: Session | undefined,
			latest = 0;
		const channel = new BroadcastChannel("school-session");
		function lock() {
			if (!active) return;
			active = false;
			setStatus("expired");
		}
		async function check() {
			const n = ++latest;
			try {
				const res = await fetch("/api/session", {
					headers,
					signal: AbortSignal.timeout(8000),
					cache: "no-store",
				});
				if (!active || n !== latest) return;
				if (res.status === 401) {
					if (session) return lock();
					setStatus("login");

					return;
				}
				if (!res.ok) throw Error();
				const data: Session = await res.json();
				if (!active || n !== latest) return;
				if (
					!data.scope ||
					!Number.isFinite(data.expires) ||
					(session && data.scope !== session.scope)
				)
					return lock();
				session = data;
				attachSession(data.scope);
				window.clearTimeout(timer);
				timer = window.setTimeout(
					lock,
					Math.max(0, data.expires * 1000 - Date.now()),
				);
				setRetry(null);
				setStatus(data);
			} catch {
				if (active && n === latest) {
					if (session) setRetry(() => async () => check());
					else {
						setStatus("error");
					}
				}
			}
		}
		function hide() {
			++latest;
			if (session) document.body.hidden = true;
		}
		function restored(e: PageTransitionEvent) {
			if (e.persisted) void check();
		}
		function focus() {
			if (active && session) void check();
		}
		channel.onmessage = lock;
		window.addEventListener(expired, lock);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", restored);
		window.addEventListener("focus", focus);
		void check();
		return () => {
			active = false;
			channel.close();
			window.clearTimeout(timer);
			window.removeEventListener(expired, lock);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", restored);
			window.removeEventListener("focus", focus);
		};
	}, []);
	if (typeof status === "object")
		return (
			<>
				{children(status.scope)}
				{retry && <ConnectionLost retry={retry} />}
			</>
		);
	if (status === "login") return <Welcome />;
	return (
		<main className={g.welcome}>
			<p role="status">
				{status === "loading"
					? "ログイン状態を確認しています…"
					: status === "error"
						? "接続を確認できませんでした。"
						: "ログイン状態が変わったか、有効期限が切れました。"}
			</p>
			{status !== "loading" && (
				<button type="button" onClick={() => location.reload()}>
					再読み込み
				</button>
			)}
		</main>
	);
}
export function SessionControls({
	scope,
	remove = false,
}: {
	scope: string;
	remove?: boolean;
}) {
	const [busy, setBusy] = useState(false);
	async function end() {
		if (
			busy ||
			(remove &&
				!window.confirm(
					"全学期の科目、授業、出欠、課題、変更履歴とアカウントを削除します。元に戻せません。削除しますか？",
				))
		)
			return;
		setBusy(true);
		try {
			const res = await fetch(remove ? "/api/account" : "/api/logout", {
				method: remove ? "DELETE" : "POST",
				headers: { ...headers, "X-School-Scope": scope },
				signal: AbortSignal.timeout(10000),
			});
			if (res.status === 401) {
				window.dispatchEvent(new Event(expired));
				return;
			}
			if (!res.ok) throw Error();
			notify();
			location.reload();
		} catch {
			setBusy(false);
			window.alert(
				"処理を確認できませんでした。接続を確認して再読み込みしてください。",
			);
		}
	}
	return (
		<button type="button" className={g.end} disabled={busy} onClick={end}>
			{remove ? (
				"アカウントを削除"
			) : (
				<>
					<LogOut size={16} />
					ログアウト
				</>
			)}
		</button>
	);
}
