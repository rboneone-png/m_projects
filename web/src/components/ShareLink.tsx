"use client";
import { useState } from "react";

/** 公開唯讀分享連結（專案擁有者）：沒有帳號的人也能看看板，但看不到描述、留言與附件 */
export default function ShareLink({ projectId, initialPath }: { projectId: string; initialPath: string | null }) {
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
      const res = await fetch(`/api/projects/${projectId}/share`, { method });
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
    <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="公開分享">
      <h2 className="font-semibold">公開唯讀分享</h2>
      <p className="text-sm text-slate-600">
        產生一條連結，沒有帳號的人（例如客戶）也能看到這個專案的看板：只有任務標題、優先級、截止日、負責人名字與標籤，<strong>看不到描述、留言、附件與成員 Email</strong>，也不能修改。連結就是密碼，知道的人都看得到；外洩了就「重新產生」，舊連結會立刻失效。
      </p>
      {path ? (
        <div className="space-y-2">
          <input readOnly aria-label="分享連結" value={url ?? ""} onFocus={(e) => e.currentTarget.select()} className="w-full rounded border bg-slate-50 px-2 py-1 font-mono text-xs" />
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
              {copied ? "✓ 已複製" : "📋 複製連結"}
            </button>
            <button disabled={busy} onClick={() => call("POST", "重新產生後，舊連結會立刻失效。確定？")} className="rounded border px-2 py-1 hover:bg-slate-50">重新產生</button>
            <button disabled={busy} onClick={() => call("DELETE", "關閉分享後，連結會立刻失效。確定？")} className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">關閉分享</button>
          </div>
        </div>
      ) : (
        <button disabled={busy} onClick={() => call("POST")} className="rounded border px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">開啟公開分享</button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
