"use client";
import { useState } from "react";

type Access = "default" | "allowed" | "blocked";
type Row = { id: string; name: string; email: string; access: string; dailyLimit: number | null; admin: boolean; today: number; week: number };
type Data = { defaults: { access: "allowed" | "blocked"; dailyLimit: number }; day: string; users: Row[] };

const ACCESS_LABEL: Record<Access, string> = { default: "依全站預設", allowed: "開放", blocked: "禁用" };
const limitText = (n: number) => (n === 0 ? "不限" : `${n} 次`);

/** 管理者設定：誰可以用 AI、每人每天幾次，並看今天與最近 7 天的用量 */
export default function AdminAi({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [defAccess, setDefAccess] = useState(initial.defaults.access);
  const [defLimit, setDefLimit] = useState(String(initial.defaults.dailyLimit));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const call = async (url: string, body: object) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await fetch(url, { method: "PATCH", body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "儲存失敗");
        return null;
      }
      return json;
    } catch {
      setError("網路錯誤，請再試一次");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveDefaults = async () => {
    const n = Number(defLimit);
    if (!defLimit.trim() || !Number.isInteger(n) || n < 0) return setError("每天次數請填 0 以上的整數（0＝不限）");
    const r = await call("/api/admin/ai", { access: defAccess, dailyLimit: n });
    if (r) {
      setData((d) => ({ ...d, defaults: r }));
      setNotice("已儲存全站預設");
    }
  };

  const saveUser = async (id: string, patch: { access?: Access; dailyLimit?: number | null }) => {
    const r = await call(`/api/admin/ai/users/${id}`, patch);
    if (r) {
      setData((d) => ({ ...d, users: d.users.map((u) => (u.id === id ? { ...u, access: r.access, dailyLimit: r.dailyLimit } : u)) }));
      setNotice("已儲存");
    }
  };

  const effective = (u: Row) => {
    const access = u.access === "allowed" || u.access === "blocked" ? u.access : data.defaults.access;
    return { access, limit: u.dailyLimit ?? data.defaults.dailyLimit };
  };
  const total = data.users.reduce((n, u) => n + u.today, 0);
  const field = "rounded border bg-white px-2 py-1 text-sm";

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">🤖 AI 使用管理</h1>
      <p className="text-sm text-slate-500">
        AI 助理與週報的費用都記在你的 Claude API 帳號。這裡決定誰可以用、每人每天幾次。你（管理者）不受限制。
        AI 助理每問一次、手動產生一份週報各算 1 次；系統自動執行的對話摘要與每週自動週報不算。
      </p>
      {error && <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}
      {notice && <div role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">✓ {notice}</div>}

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="全站預設">
        <h2 className="font-semibold">全站預設</h2>
        <div className="flex flex-wrap items-end gap-4 text-sm">
          <label className="space-y-1">
            <span className="block text-slate-500">新使用者預設</span>
            <select aria-label="預設權限" value={defAccess} onChange={(e) => setDefAccess(e.target.value as "allowed" | "blocked")} className={field}>
              <option value="allowed">開放使用 AI</option>
              <option value="blocked">禁用（要個別開放）</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-slate-500">每人每天（0＝不限）</span>
            <input
              aria-label="預設每天次數"
              type="number"
              min={0}
              max={10000}
              value={defLimit}
              onChange={(e) => setDefLimit(e.target.value)}
              className={`${field} w-24`}
            />
          </label>
          <button onClick={saveDefaults} disabled={busy} className="rounded bg-slate-900 px-4 py-1.5 text-white disabled:opacity-50">儲存</button>
        </div>
      </section>

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="使用者">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">每位使用者</h2>
          <span className="text-sm text-slate-500" data-testid="today-total">今天全站共 {total} 次</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-normal">使用者</th>
                <th className="py-1 pr-3 text-right font-normal">今天</th>
                <th className="py-1 pr-3 text-right font-normal">7 天</th>
                <th className="py-1 pr-3 font-normal">權限</th>
                <th className="py-1 font-normal">每天次數</th>
              </tr>
            </thead>
            <tbody className="align-top">
              {data.users.map((u) => {
                const e = effective(u);
                return (
                  <tr key={u.id} className="border-t" data-testid="ai-user">
                    <td className="py-2 pr-3">
                      <div className="font-medium">
                        {u.name} {u.admin && <span className="rounded bg-slate-100 px-1.5 text-xs font-normal text-slate-600">管理者</span>}
                      </div>
                      <div className="max-w-52 truncate text-xs text-slate-500" title={u.email}>{u.email}</div>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums" data-testid="used">
                      {u.today}
                      {!u.admin && e.access === "allowed" && e.limit > 0 && <span className="text-slate-400"> / {e.limit}</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-slate-600">{u.week}</td>
                    <td className="py-2 pr-3">
                      {u.admin ? (
                        <span className="text-slate-500">不受限制</span>
                      ) : (
                        <select
                          aria-label={`${u.name} 的 AI 權限`}
                          value={u.access}
                          disabled={busy}
                          onChange={(ev) => saveUser(u.id, { access: ev.target.value as Access })}
                          className={field}
                        >
                          {(Object.keys(ACCESS_LABEL) as Access[]).map((k) => (
                            <option key={k} value={k}>
                              {k === "default" ? `依全站預設（${data.defaults.access === "allowed" ? "開放" : "禁用"}）` : ACCESS_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="py-2">
                      {!u.admin && (
                        <input
                          aria-label={`${u.name} 每天次數`}
                          type="number"
                          min={0}
                          max={10000}
                          disabled={busy}
                          defaultValue={u.dailyLimit ?? ""}
                          placeholder={`預設 ${limitText(data.defaults.dailyLimit)}`}
                          key={`${u.id}-${u.dailyLimit}`}
                          onBlur={(ev) => {
                            const v = ev.target.value.trim();
                            const next = v === "" ? null : Number(v);
                            if (next !== u.dailyLimit) void saveUser(u.id, { dailyLimit: next });
                          }}
                          className={`${field} w-28`}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">每天次數留空＝依全站預設；0＝不限。目前是 {data.day} 這一天的用量，每天午夜重新計算。</p>
      </section>
    </div>
  );
}
