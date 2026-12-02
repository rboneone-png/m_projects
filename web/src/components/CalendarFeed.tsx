"use client";
import { useState } from "react";

/** 行事曆訂閱：把「指派給我、有截止日、還沒完成」的任務訂閱到 Google／Apple／Outlook 行事曆 */
export default function CalendarFeed({ initialPath }: { initialPath: string | null }) {
  const [path, setPath] = useState(initialPath);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = path && typeof window !== "undefined" ? window.location.origin + path : path;

  async function call(method: "POST" | "DELETE", confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/account/calendar", { method });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "操作失敗");
      setPath(json.path);
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="行事曆訂閱">
      <h2 className="text-lg font-semibold">行事曆訂閱</h2>
      <p className="text-sm text-slate-600">
        把「指派給你、有截止日、還沒完成」的任務放進 Google、Apple 或 Outlook 行事曆（以「從網址訂閱」加入）。網址就是密碼，知道的人看得到你的任務標題與截止日，不要貼到公開的地方；外洩了就按「重新產生」。行事曆通常每隔幾小時才會更新。
      </p>
      {path ? (
        <div className="space-y-2">
          <input readOnly aria-label="行事曆訂閱網址" value={url ?? ""} onFocus={(e) => e.currentTarget.select()} className="w-full rounded border bg-slate-50 px-2 py-1 font-mono text-xs" />
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url ?? "");
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  // 無法自動複製時，使用者可以手動選取
                }
              }}
              className="rounded border px-2 py-1 hover:bg-slate-50"
            >
              {copied ? "✓ 已複製" : "📋 複製網址"}
            </button>
            <button disabled={busy} onClick={() => call("POST", "重新產生後，舊網址會立刻失效，已訂閱的行事曆要換成新網址。確定？")} className="rounded border px-2 py-1 hover:bg-slate-50">重新產生</button>
            <button disabled={busy} onClick={() => call("DELETE", "關閉後網址會立刻失效。確定？")} className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">關閉訂閱</button>
          </div>
        </div>
      ) : (
        <button disabled={busy} onClick={() => call("POST")} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">開啟行事曆訂閱</button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
