"use client";
import { useState } from "react";
import LocalTime from "./LocalTime";

type Channel = { id: string; kind: string; name: string; host: string; enabled: boolean; failCount: number; lastOkAt: string | null; lastError: string | null };

const KINDS = [
  { key: "discord", label: "Discord" },
  { key: "slack", label: "Slack" },
  { key: "line", label: "LINE" },
  { key: "generic", label: "自訂 Webhook" },
];
const HELP: Record<string, string> = {
  discord: "Discord 頻道 → 編輯頻道 → 整合 → Webhook → 新 Webhook → 複製 Webhook 網址",
  slack: "在 Slack 建立「Incoming Webhook」應用程式，複製 Webhook 網址",
  line: "LINE Developers 建立 Messaging API 頻道，取得 Channel access token；你的 userId 在該頻道的 Basic settings 最下面（U 開頭）。要先加該官方帳號為好友才收得到",
  generic: "我們會用 POST 送 JSON：type、message、link、actor、createdAt、text。可選填 Bearer 金鑰",
};

/** 外部通知管道：站內通知同時轉發到 Discord／Slack／LINE／Webhook */
export default function NotifyChannels({ initial }: { initial: Channel[] }) {
  const [list, setList] = useState(initial);
  const [kind, setKind] = useState("discord");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, string>>({});

  const input = "w-full rounded border px-2 py-1.5 text-sm";
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body = kind === "line" ? { kind, name, token, target } : { kind, name, url, ...(kind === "generic" && token ? { token } : {}) };
      const res = await fetch("/api/account/channels", { method: "POST", body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "新增失敗");
      setList((l) => [...l, json]);
      setName("");
      setUrl("");
      setToken("");
      setTarget("");
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const test = async (id: string) => {
    setResult((r) => ({ ...r, [id]: "傳送中…" }));
    const res = await fetch(`/api/account/channels/${id}/test`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setResult((r) => ({ ...r, [id]: res.ok ? (json.ok ? "✓ 已傳送，請到對方 App 確認" : `✗ ${json.error}`) : `✗ ${json.error ?? "失敗"}` }));
    if (res.ok && json.ok) setList((l) => l.map((c) => (c.id === id ? { ...c, enabled: true, failCount: 0, lastError: null } : c)));
  };
  const remove = async (id: string) => {
    if (!confirm("確定刪除這個通知管道？")) return;
    const res = await fetch(`/api/account/channels/${id}`, { method: "DELETE" });
    if (res.ok) setList((l) => l.filter((c) => c.id !== id));
  };

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="外部通知">
      <h2 className="text-lg font-semibold">外部通知</h2>
      <p className="text-sm text-slate-600">
        站內的每一則通知（指派、留言、到期提醒、週報…）也會同時傳到你的 Discord、Slack、LINE 或自訂網址。通知內容（含任務標題）會送到對方的服務，請只填你信任的目標。Webhook 網址等同密碼，儲存後不會再顯示。
      </p>

      {list.length > 0 && (
        <ul className="divide-y rounded border" data-testid="channels">
          {list.map((c) => (
            <li key={c.id} className="space-y-1 p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{c.name}</span>
                <span className="rounded bg-slate-100 px-1.5 text-xs">{KINDS.find((k) => k.key === c.kind)?.label ?? c.kind}</span>
                <span className="text-xs text-slate-500">{c.host}</span>
                {!c.enabled && <span className="rounded bg-red-100 px-1.5 text-xs text-red-700">已停用</span>}
                <span className="ml-auto flex gap-2">
                  <button onClick={() => test(c.id)} aria-label={`傳測試訊息到「${c.name}」`} className="rounded border px-2 py-0.5 hover:bg-slate-50">傳測試訊息</button>
                  <button onClick={() => remove(c.id)} aria-label={`刪除「${c.name}」`} className="rounded border px-2 py-0.5 text-red-600 hover:bg-red-50">刪除</button>
                </span>
              </div>
              {c.lastError && <p className="text-xs text-red-600">最近一次失敗：{c.lastError}</p>}
              {c.lastOkAt && !c.lastError && <p className="text-xs text-slate-500">最近成功：<LocalTime iso={c.lastOkAt} /></p>}
              {result[c.id] && <p className="text-xs" role="status">{result[c.id]}</p>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={create} className="space-y-2" aria-label="新增通知管道">
        <div className="flex gap-2">
          <select aria-label="種類" value={kind} onChange={(e) => setKind(e.target.value)} className="rounded border bg-white px-2 py-1.5 text-sm">
            {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
          <input aria-label="名稱" placeholder="名稱，例如：我的 Discord" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={input} />
        </div>
        {kind !== "line" && <input aria-label="Webhook 網址" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className={input} />}
        {(kind === "line" || kind === "generic") && (
          <input aria-label={kind === "line" ? "Channel access token" : "Bearer 金鑰（選填）"} type="password" autoComplete="off" placeholder={kind === "line" ? "Channel access token" : "Bearer 金鑰（選填）"} value={token} onChange={(e) => setToken(e.target.value)} className={input} />
        )}
        {kind === "line" && <input aria-label="LINE userId" placeholder="LINE userId（U 開頭）" value={target} onChange={(e) => setTarget(e.target.value)} className={input} />}
        <p className="text-xs text-slate-500">{HELP[kind]}</p>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={busy || !name.trim()} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">新增</button>
      </form>
    </section>
  );
}
