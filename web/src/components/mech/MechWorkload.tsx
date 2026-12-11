"use client";
import Link from "next/link";

type Row = { id: string; name: string; dept: string; legacy: boolean; pm: number; owner: number; total: number; red: number };

export default function MechWorkload({ rows, overload, admin }: { rows: Row[]; overload: number; admin: boolean }) {
  const max = Math.max(overload, ...rows.map((r) => r.total));
  const exportCsv = () => {
    const q2 = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["人員", "職能", "PM 案數", "負責案數", "合計", "逾期", "狀態"], ...rows.map((r) => [r.name, r.dept, r.pm, r.owner, r.total, r.red, r.total > overload ? "超載" : "正常"])];
    const blob = new Blob(["\ufeff" + lines.map((l) => l.map(q2).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mech-workload.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="space-y-4" data-testid="mech-workload">
      <section className="rounded-lg border bg-white p-4" aria-label="人員管理">
        <h2 className="mb-1 font-semibold">人員</h2>
        <p className="text-sm text-slate-500">
          人員統一由「管理 → 使用者」維護（新增、改名、刪除、職能都在那裡），機構專案不再另外建立人員；案子的 PM、負責人也從這些使用者中選。
          {admin ? <> <Link href="/admin/users" className="text-blue-700 underline">前往管理使用者</Link></> : "需要新增或調整人員，請洽管理者。"}
        </p>
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="人力負荷">
        <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-semibold">人力負荷</h2><button type="button" onClick={exportCsv} className="rounded border px-2 py-0.5 text-xs hover:bg-slate-50">⬇️ 匯出 CSV</button></div>
        <p className="mb-3 text-sm text-slate-500">統計「進行中」與「等待外部」的案子，PM 與負責人各算一案。超過 {overload} 案標示超載，先調整優先順序再接新案。</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="p-1">人員</th><th>職能</th><th className="text-right">PM</th><th className="text-right">負責</th><th className="text-right">合計</th><th className="w-1/5">負荷</th><th>逾期</th><th>狀態</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const over = r.total > overload;
                return (
                  <tr key={r.id} className="border-t" data-testid="person-row">
                    <td className="p-1 font-medium">{r.name}{r.legacy && <span title="案子上有這個名字，但管理裡沒有同名的使用者" className="ml-1 rounded bg-amber-100 px-1.5 text-xs font-normal text-amber-800">非使用者</span>}</td>
                    <td className="text-slate-600">{r.dept || "-"}</td>
                    <td className="text-right font-mono">{r.pm}</td><td className="text-right font-mono">{r.owner}</td><td className="text-right font-mono" data-testid="person-total">{r.total}</td>
                    <td><div className="h-2.5 overflow-hidden rounded border bg-slate-100"><div className={`h-full ${over ? "bg-red-600" : "bg-blue-600"}`} style={{ width: `${(r.total / max) * 100}%` }} /></div></td>
                    <td className="font-mono">{r.red}</td>
                    <td><span data-testid="person-state" className={`rounded-full px-2 text-xs ${over ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>{over ? "超載" : "正常"}</span></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-slate-400">尚無使用者</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
