"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

/** 登入／註冊（第一步：寄驗證信）／忘記密碼 共用表單 */
export default function AuthForm({ mode }: { mode: "login" | "register" | "forgot" }) {
  const router = useRouter();
  const search = useSearchParams();
  const [error, setError] = useState("");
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
        router.replace(dest);
        router.refresh();
      }}
    >
      <h1 className="text-xl font-bold">{title}</h1>
      {mode === "register" && <input name="name" required maxLength={100} placeholder="姓名" className="w-full rounded border px-3 py-2" />}
      <input name="email" type="email" required placeholder="Email" autoComplete="email" className="w-full rounded border px-3 py-2" />
      {mode === "login" && (
        <input name="password" type="password" required placeholder="密碼" autoComplete="current-password" className="w-full rounded border px-3 py-2" />
      )}
      {mode === "register" && <p className="text-xs text-slate-500">我們會寄一封驗證信，點連結後再設定密碼。</p>}
      {mode === "forgot" && <p className="text-xs text-slate-500">輸入註冊的 Email，我們會寄出重設密碼的連結。</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={loading} className="w-full rounded bg-slate-900 py-2 text-white disabled:opacity-50">
        {{ login: "登入", register: "寄出驗證信", forgot: "寄出重設連結" }[mode]}
      </button>
      <div className="flex justify-between text-sm text-slate-500">
        {mode === "login" ? (
          <>
            <Link href="/forgot" className="underline">忘記密碼？</Link>
            <Link href="/register" className="underline">註冊新帳號</Link>
          </>
        ) : (
          <Link href="/login" className="mx-auto underline">回到登入</Link>
        )}
      </div>
    </form>
  );
}
