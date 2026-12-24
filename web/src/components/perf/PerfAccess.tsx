"use client";
import { useEffect, useState } from "react";

type Row = { id: string; name: string; email: string; admin: boolean; role: string };
const OPTIONS: [string, string][] = [["none", "無權限（看不到績效管理）"], ["self", "僅看自己的結果"], ["rater", "評核人"], ["manager", "績效管理者"]];

/** 績效管理權限：全站管理者替每位成員設定 */
export default function PerfAccess() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const load = async () => {
    const res = await fetch("/api/perf/access");
    if (res.ok) setRows(await res.json());
  };
  useEffect(() => {
    load();
  }, []);
  const set = async (id: string, role: string) => {
    setError("");
    const res = await fetch("/api/perf/access", { method: "PUT", body: JSON.stringify({ userId: id, role }) });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "儲存失敗");
    setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, role } : r)));
  };
  const shown = (rows ?? []).filter((r) => !q.trim() || `${r.name} ${r.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="績效管理權限" data-testid="perf-access">
      <h2 className="font-semibold">權限設定</h2>
      <ul className="space-y-0.5 text-sm text-slate-500">
        <li><b>無權限</b>：看不到「績效管理」入口，直接進網址也是找不到頁面（預設）</li>
        <li><b>僅看自己的結果</b>：只能看到自己「定稿」後的評核結果</li>
        <li><b>評核人</b>：可以替「被指派給自己」的評核評分、寫評語；也看得到自己的定稿結果</li>
        <li><b>績效管理者</b>：管理評核項目、建立／指派／定稿所有評核、看全部結果與匯出</li>
        <li>全站管理者一律擁有最高權限，只有全站管理者能在這裡改權限</li>
      </ul>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <input type="search" aria-label="搜尋成員" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 搜尋姓名或 Email" className="w-full rounded border px-3 py-1.5 text-sm sm:max-w-xs" />
      <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="成員權限">
        <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">成員</th><th>Email</th><th>績效管理權限</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id} className="border-t" data-user={r.name}>
              <td className="py-1.5 font-medium">{r.name}</td>
              <td className="text-slate-500">{r.email}</td>
              <td>
                {r.admin ? (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">全站管理者（最高權限）</span>
                ) : (
                  <select aria-label={`${r.name} 的績效管理權限`} value={r.role} onChange={(e) => set(r.id, e.target.value)} className="rounded border bg-white px-2 py-1">
                    {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                )}
              </td>
            </tr>
          ))}
          {rows && shown.length === 0 && <tr><td colSpan={3} className="py-3 text-center text-slate-400">沒有符合的成員</td></tr>}
        </tbody>
      </table>
      </div>
    </section>
  );
}
