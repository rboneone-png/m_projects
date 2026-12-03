"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { id: string; name: string; dept: string; pm: number; owner: number; total: number; red: number };

export default function MechWorkload({ rows, depts, overload }: { rows: Row[]; depts: string[]; overload: number }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [dept, setDept] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<Row | null>(null);
  const [to, setTo] = useState("");
  const max = Math.max(overload, ...rows.map((r) => r.total));

  const call = async (url: string, method: string, body?: object) => {
    setError("");
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "操作失敗"); return false; }
    router.refresh();
    return true;
  };
  const exportCsv = () => {
    const q2 = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["人員", "部門", "PM 案數", "負責案數", "合計", "逾期", "狀態"], ...rows.map((r) => [r.name, r.dept, r.pm, r.owner, r.total, r.red, r.total > overload ? "超載" : "正常"])];
    const blob = new Blob(["\ufeff" + lines.map((l) => l.map(q2).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mech-workload.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const add = async () => { if (await call("/api/mech/people", "POST", { name, dept })) { setName(""); setDept(""); } };
  const deptOpts = (cur: string) => [...depts, ...(cur && !depts.includes(cur) ? [cur] : [])];
  const sel = "rounded border bg-white px-2 py-1 text-sm";

  return (
    <div className="space-y-4" data-testid="mech-workload">
      <section className="rounded-lg border bg-white p-4" aria-label="人員管理">
        <h2 className="mb-1 font-semibold">人員管理</h2>
        <p className="mb-3 text-sm text-slate-500">新增人員後，就能在案子中指定為 PM 或負責人。移除人員時可把進行中的案子改派給別人。</p>
        <div className="flex flex-wrap gap-2">
          <input aria-label="新增人員姓名" placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} className={sel} />
          <select aria-label="新增人員部門" value={dept} onChange={(e) => setDept(e.target.value)} className={sel}><option value="">-</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
          <button type="button" onClick={add} className="rounded bg-slate-900 px-3 py-1 text-sm text-white">新增人員</button>
        </div>
        {error && <div role="alert" className="mt-2 text-sm text-red-700">⚠️ {error}</div>}
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="人力負荷">
        <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-semibold">人力負荷</h2><button type="button" onClick={exportCsv} className="rounded border px-2 py-0.5 text-xs hover:bg-slate-50">⬇️ 匯出 CSV</button></div>
        <p className="mb-3 text-sm text-slate-500">統計「進行中」與「等待外部」的案子，PM 與負責人各算一案。超過 {overload} 案標示超載，先調整優先順序再接新案。</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="p-1">人員</th><th>部門</th><th className="text-right">PM</th><th className="text-right">負責</th><th className="text-right">合計</th><th className="w-1/5">負荷</th><th>逾期</th><th>狀態</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const over = r.total > overload;
                return (
                  <tr key={r.id} className="border-t" data-testid="person-row">
                    <td className="p-1"><input aria-label={`${r.name} 姓名`} defaultValue={r.name} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.name && call(`/api/mech/people/${r.id}`, "PATCH", { name: e.target.value })} className="w-32 rounded border bg-white px-2 py-1" /></td>
                    <td><select aria-label={`${r.name} 的部門`} value={r.dept} onChange={(e) => call(`/api/mech/people/${r.id}`, "PATCH", { dept: e.target.value })} className={sel}><option value="">-</option>{deptOpts(r.dept).map((d) => <option key={d}>{d}</option>)}</select></td>
                    <td className="text-right font-mono">{r.pm}</td><td className="text-right font-mono">{r.owner}</td><td className="text-right font-mono" data-testid="person-total">{r.total}</td>
                    <td><div className="h-2.5 overflow-hidden rounded border bg-slate-100"><div className={`h-full ${over ? "bg-red-600" : "bg-blue-600"}`} style={{ width: `${(r.total / max) * 100}%` }} /></div></td>
                    <td className="font-mono">{r.red}</td>
                    <td><span data-testid="person-state" className={`rounded-full px-2 text-xs ${over ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>{over ? "超載" : "正常"}</span></td>
                    <td><button type="button" onClick={() => { setRemoving(r); setTo(""); }} className="rounded border px-2 py-0.5 text-xs">移除</button></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-slate-400">尚無人員，請在上方新增</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {removing && (
        <div className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
          <div role="dialog" aria-label="移除人員" className="my-auto w-full max-w-sm space-y-3 rounded-lg bg-white p-5 shadow-xl">
            <h2 className="text-lg font-bold">移除 {removing.name}</h2>
            <p className="text-sm text-slate-600">{removing.total > 0 ? `目前擔任 ${removing.total} 個案子的 PM／負責人。可改派給別人（未完成的案子），或不改派直接移除（案子上的名字會保留）。` : "這個人目前沒有案子。"}</p>
            <label className="block text-sm">改派給<select aria-label="改派給" value={to} onChange={(e) => setTo(e.target.value)} className={`mt-1 w-full ${sel}`}><option value="">不改派</option>{rows.filter((r) => r.id !== removing.id).map((r) => <option key={r.id}>{r.name}</option>)}</select></label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRemoving(null)} className="rounded border px-3 py-1.5 text-sm">取消</button>
              <button type="button" onClick={async () => { if (await call(`/api/mech/people/${removing.id}${to ? `?reassign=${encodeURIComponent(to)}` : ""}`, "DELETE")) setRemoving(null); }} className="rounded border border-red-600 px-3 py-1.5 text-sm text-red-700">確認移除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
