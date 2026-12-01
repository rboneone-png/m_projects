"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const search = useSearchParams();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isLogin = mode === "login";

  // 只允許站內相對路徑，避免 open redirect
  const next = search.get("next");
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <form
      className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        const body = Object.fromEntries(new FormData(e.currentTarget));
        const res = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(body) });
        setLoading(false);
        if (!res.ok) return setError((await res.json()).error ?? "發生錯誤");
        router.replace(dest);
        router.refresh();
      }}
    >
      <h1 className="text-xl font-bold">{isLogin ? "登入" : "註冊"}</h1>
      {!isLogin && <input name="name" required placeholder="姓名" className="w-full rounded border px-3 py-2" />}
      <input name="email" type="email" required placeholder="Email" autoComplete="email" className="w-full rounded border px-3 py-2" />
      <input
        name="password"
        type="password"
        required
        minLength={isLogin ? undefined : 8}
        placeholder={isLogin ? "密碼" : "密碼（至少 8 字元）"}
        autoComplete={isLogin ? "current-password" : "new-password"}
        className="w-full rounded border px-3 py-2"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={loading} className="w-full rounded bg-slate-900 py-2 text-white disabled:opacity-50">
        {isLogin ? "登入" : "建立帳號"}
      </button>
      <p className="text-center text-sm text-slate-500">
        {isLogin ? (
          <>還沒有帳號？<Link href="/register" className="underline">註冊</Link></>
        ) : (
          <>已有帳號？<Link href="/login" className="underline">登入</Link></>
        )}
      </p>
    </form>
  );
}
