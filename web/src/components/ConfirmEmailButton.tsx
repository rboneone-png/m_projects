"use client";
import Link from "next/link";
import { useState } from "react";

export default function ConfirmEmailButton({ token }: { token: string }) {
  const [state, setState] = useState<{ loading?: boolean; error?: string; done?: string }>({});

  if (state.done)
    return (
      <div className="space-y-3">
        <p className="text-sm text-emerald-700">已改為 {state.done}，之後請用新 Email 登入。</p>
        <Link href="/" className="block text-center text-sm underline">回到首頁</Link>
      </div>
    );

  return (
    <div className="space-y-3">
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button
        disabled={state.loading}
        className="w-full rounded bg-slate-900 py-2 text-white disabled:opacity-50"
        onClick={async () => {
          setState({ loading: true });
          const res = await fetch("/api/account/email/confirm", { method: "POST", body: JSON.stringify({ token }) });
          const data = await res.json().catch(() => ({}));
          setState(res.ok ? { done: data.email } : { error: data.error ?? "發生錯誤" });
        }}
      >
        確認變更
      </button>
    </div>
  );
}
