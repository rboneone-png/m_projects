"use client";
import { useState } from "react";

export default function SetPasswordForm({
  token,
  type,
  email,
  name,
}: {
  token: string;
  type: "signup" | "reset";
  email: string;
  name: string | null;
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const signup = type === "signup";

  return (
    <form
      className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const password = String(f.get("password"));
        if (password !== f.get("confirm")) return setError("兩次輸入的密碼不一致");
        setLoading(true);
        setError("");
        const res = await fetch("/api/auth/complete", { method: "POST", body: JSON.stringify({ token, password }) });
        setLoading(false);
        if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "發生錯誤");
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 刻意整頁導向（Next 16 會快取登入前的轉址）
        window.location.assign("/");
      }}
    >
      <h1 className="text-xl font-bold">{signup ? "完成註冊" : "重設密碼"}</h1>
      <p className="text-sm text-slate-600">
        {signup && name ? `${name}，` : ""}
        {email}
      </p>
      {/* 讓瀏覽器密碼管理員知道這是哪個帳號 */}
      <input type="hidden" name="username" value={email} autoComplete="username" readOnly />
      <input name="password" type="password" required minLength={8} maxLength={200} placeholder="新密碼（至少 8 字元）" autoComplete="new-password" className="w-full rounded border px-3 py-2" />
      <input name="confirm" type="password" required minLength={8} maxLength={200} placeholder="再輸入一次" autoComplete="new-password" className="w-full rounded border px-3 py-2" />
      {!signup && <p className="text-xs text-slate-500">重設後，所有裝置都會被登出。</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={loading} className="w-full rounded bg-slate-900 py-2 text-white disabled:opacity-50">
        {signup ? "建立帳號" : "更新密碼"}
      </button>
    </form>
  );
}
