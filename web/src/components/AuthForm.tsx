"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

const GOOGLE_ERRORS: Record<string, string> = {
  google_failed: "Google 登入失敗，請再試一次。",
  google_cancelled: "已取消 Google 登入。",
  google_unverified: "這個 Google 帳號的 Email 尚未驗證。",
  google_email_exists: "這個 Email 已經有帳號。請先用密碼登入，再到「帳號設定」連結 Google。",
  google_not_configured: "尚未設定 Google 登入。",
  google_registration_closed: "目前不開放自行註冊，請聯絡網站管理者取得邀請連結。",
};

/** 登入／註冊（第一步：寄驗證信）／忘記密碼 共用表單 */
export default function AuthForm({
  mode,
  googleEnabled = false,
  canRegister = true,
}: {
  mode: "login" | "register" | "forgot";
  googleEnabled?: boolean;
  /** 不開放自行註冊時，登入頁不顯示「註冊新帳號」 */
  canRegister?: boolean;
}) {
  const search = useSearchParams();
  const [error, setError] = useState(() => GOOGLE_ERRORS[search.get("error") ?? ""] ?? "");
  const [sent, setSent] = useState(""); // 寄信成功後顯示的訊息
  const [loading, setLoading] = useState(false);

  // 只允許站內相對路徑，避免 open redirect
  const next = search.get("next");
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const title = { login: "登入", register: "註冊", forgot: "忘記密碼" }[mode];

  if (sent)
    return (
      <div className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">請到信箱收信</h1>
        <p className="text-sm text-slate-600">{sent}</p>
        <p className="text-sm text-slate-500">沒收到的話，請檢查垃圾郵件，或幾分鐘後再試一次。</p>
        <Link href="/login" className="block text-center text-sm underline">回到登入</Link>
      </div>
    );

  return (
    <form
      className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        const body = Object.fromEntries(new FormData(e.currentTarget));
        const res = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        setLoading(false);
        if (!res.ok) return setError(data.error ?? "發生錯誤");
        if (mode !== "login") return setSent(data.message);
        // 整頁導向：Next 16 的前端路由會沿用登入前預取到的「/ → /login」轉址，登入後會停在登入頁
        window.location.assign(dest);
      }}
    >
      <h1 className="text-xl font-bold">{title}</h1>
      {googleEnabled && mode !== "forgot" && (
        <>
          <a
            href={`/api/auth/google?next=${encodeURIComponent(dest)}`}
            className="flex w-full items-center justify-center gap-2 rounded border py-2 hover:bg-slate-50"
          >
            <span className="font-bold text-[#4285F4]">G</span> 使用 Google {mode === "login" ? "登入" : "註冊"}
          </a>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />或用 Email<span className="h-px flex-1 bg-slate-200" />
          </div>
        </>
      )}
      {mode === "register" && <input name="name" required maxLength={100} placeholder="姓名" className="w-full rounded border px-3 py-2" />}
      <input name="email" type="email" required placeholder="Email" autoComplete="email" className="w-full rounded border px-3 py-2" />
      {mode === "login" && (
        <input name="password" type="password" required placeholder="密碼" autoComplete="current-password" className="w-full rounded border px-3 py-2" />
      )}
      {mode === "register" && <p className="text-xs text-slate-500">我們會寄一封驗證信，點連結後再設定密碼。</p>}
      {mode === "forgot" && (
        <p className="text-xs text-slate-500">輸入註冊的 Email，我們會寄出重設密碼的連結。收不到信的話，請聯絡網站管理者幫你產生重設連結。</p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={loading} className="w-full rounded bg-slate-900 py-2 text-white disabled:opacity-50">
        {{ login: "登入", register: "寄出驗證信", forgot: "寄出重設連結" }[mode]}
      </button>
      <div className="flex justify-between text-sm text-slate-500">
        {mode === "login" ? (
          <>
            <Link href="/forgot" className="underline">忘記密碼？</Link>
            {canRegister ? <Link href="/register" className="underline">註冊新帳號</Link> : <span />}
          </>
        ) : (
          <Link href="/login" className="mx-auto underline">回到登入</Link>
        )}
      </div>
    </form>
  );
}
