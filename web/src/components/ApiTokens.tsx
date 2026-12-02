"use client";
import { useState } from "react";
import LocalTime from "./LocalTime";

type Token = { id: string; name: string; scope: string; prefix: string; createdAt: string; lastUsedAt: string | null };
type Created = Token & { token: string };

const SCOPE_LABEL: Record<string, string> = { read: "唯讀", write: "可修改" };

function CopyBox({ label, value, testId }: { label: string; value: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <span>{label}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              // 無法自動複製時，使用者可以手動選取
            }
          }}
          className="rounded border px-2 py-0.5 hover:bg-slate-50"
        >
          {copied ? "✓ 已複製" : "📋 複製"}
        </button>
      </div>
      <textarea readOnly rows={Math.min(4, value.split("\n").length + 1)} value={value} data-testid={testId} aria-label={label} onFocus={(e) => e.currentTarget.select()} className="w-full resize-none rounded border bg-slate-50 px-2 py-1 font-mono text-xs" />
    </div>
  );
}

/** 個人存取金鑰（MCP）：建立（只顯示一次）、列表、撤銷，並附上 Claude Code／Claude Desktop 的設定方式 */
export default function ApiTokens({ initial, endpoint }: { initial: Token[]; endpoint: string }) {
  const [tokens, setTokens] = useState(initial);
  const [created, setCreated] = useState<Created | null>(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState("read");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/account/tokens", { method: "POST", body: JSON.stringify({ name, scope }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "建立失敗");
      const { token, ...row } = json as Created;
      setCreated({ ...row, token });
      setTokens((ts) => [row, ...ts]);
      setName("");
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (t: Token) => {
    if (!confirm(`撤銷「${t.name}」？使用這把金鑰的 AI 工具會立刻無法連線。`)) return;
    setError("");
    const res = await fetch(`/api/account/tokens/${t.id}`, { method: "DELETE" });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "撤銷失敗");
    setTokens((ts) => ts.filter((x) => x.id !== t.id));
    if (created?.id === t.id) setCreated(null);
  };

  const key = created?.token ?? "<你的金鑰>";
  const code = `claude mcp add --transport http m-projects ${endpoint} --header "Authorization: Bearer ${key}"`;
  const desktop = JSON.stringify(
    { mcpServers: { "m-projects": { command: "npx", args: ["-y", "mcp-remote", endpoint, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: `Bearer ${key}` } } } },
    null,
    2,
  );
  const field = "rounded border bg-white px-3 py-2 text-sm";

  return (
    <section className="space-y-4 rounded-lg border bg-white p-4" aria-label="AI 工具存取">
      <div>
        <h2 className="font-semibold">🔌 AI 工具存取（MCP）</h2>
        <p className="mt-1 text-sm text-slate-500">
          讓 Claude Desktop、Claude Code 等支援 MCP 的 AI 工具，用你的身分查詢專案、任務（金鑰設成「可修改」時也能新增、修改任務與留言）。
          權限和你在網站上完全一樣，金鑰不會給你沒有的權限。
        </p>
      </div>
      {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</p>}

      {created && (
        <div className="space-y-3 rounded-lg border border-green-300 bg-green-50 p-3" data-testid="created-token">
          <p className="text-sm font-medium">金鑰「{created.name}」已建立。<strong>這串金鑰只會顯示這一次</strong>，請現在複製；關掉後只能撤銷重建。</p>
          <CopyBox label="金鑰" value={created.token} testId="token-value" />
          <CopyBox label="Claude Code 指令" value={code} />
          <details className="text-sm">
            <summary className="cursor-pointer text-slate-600">Claude Desktop 設定（需要先安裝 Node.js）</summary>
            <p className="my-2 text-xs text-slate-500">打開 Claude Desktop 的設定 → 開發人員 → 編輯設定，把下面的內容加進 claude_desktop_config.json，重新啟動。</p>
            <CopyBox label="claude_desktop_config.json" value={desktop} />
          </details>
          <button onClick={() => setCreated(null)} className="text-sm text-slate-500 hover:text-slate-900">我已複製，關閉</button>
        </div>
      )}

      <form onSubmit={create} className="flex flex-wrap items-end gap-3 text-sm">
        <label className="min-w-40 flex-1 space-y-1">
          <span className="block text-slate-500">名稱（例如：我的筆電）</span>
          <input aria-label="金鑰名稱" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={`${field} w-full`} required />
        </label>
        <label className="space-y-1">
          <span className="block text-slate-500">權限</span>
          <select aria-label="金鑰權限" value={scope} onChange={(e) => setScope(e.target.value)} className={field}>
            <option value="read">唯讀</option>
            <option value="write">可修改</option>
          </select>
        </label>
        <button disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">建立金鑰</button>
      </form>

      {tokens.length === 0 ? (
        <p className="text-sm text-slate-400">還沒有金鑰</p>
      ) : (
        <ul className="divide-y text-sm" aria-label="金鑰列表">
          {tokens.map((t) => (
            <li key={t.id} data-testid="token" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {t.name} <span className="rounded bg-slate-100 px-1.5 text-xs font-normal text-slate-600">{SCOPE_LABEL[t.scope] ?? t.scope}</span>
                </div>
                <div className="text-xs text-slate-500">
                  <code>{t.prefix}…</code> · 建立 <LocalTime iso={t.createdAt} /> · {t.lastUsedAt ? <>最後使用 <LocalTime iso={t.lastUsedAt} /></> : "從未使用"}
                </div>
              </div>
              <button onClick={() => revoke(t)} aria-label={`撤銷「${t.name}」`} className="whitespace-nowrap rounded border px-3 py-1 text-xs text-red-600 hover:bg-red-50">撤銷</button>
            </li>
          ))}
        </ul>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-600">網址與設定方式（不含金鑰）</summary>
        <div className="mt-2 space-y-2">
          <CopyBox label="MCP 網址" value={endpoint} />
          <CopyBox label="Claude Code 指令" value={`claude mcp add --transport http m-projects ${endpoint} --header "Authorization: Bearer <你的金鑰>"`} />
        </div>
      </details>
    </section>
  );
}
