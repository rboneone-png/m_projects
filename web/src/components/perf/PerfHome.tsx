"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import PerfTrend from "./PerfTrend";

type Row = { id: string; rank: number | null; templateId: string; employeeName: string; raterName: string | null; templateName: string; level: string; period: string; status: string; total: number | null; grade: string | null; progress: string; mine: boolean; assignedToMe: boolean };
type Opt = { id: string; name: string };
const inp = "rounded border bg-white px-2 py-1.5 text-sm";

/** 評核清單；績效管理者另有「新增評核」與匯出總表 */
export default function PerfHome({ manager, templates, people }: { manager: boolean; templates: Opt[]; people: Opt[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [f, setF] = useState({ templateId: "", employeeId: "", raterId: "", level: "", period: String(new Date().getFullYear()) });
  useEffect(() => {
    fetch("/api/perf/reviews").then((r) => (r.ok ? r.json() : [])).then(setRows).catch(() => setRows([]));
  }, []);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/perf/reviews", { method: "POST", body: JSON.stringify({ ...f, raterId: f.raterId || null }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "建立失敗");
    router.push(`/perf/review/${j.id}`);
  };
  const shown = (rows ?? []).filter((r) => !q.trim() || `${r.employeeName} ${r.templateName} ${r.period} ${r.level} ${r.raterName ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-4">
      {manager && (
        <form onSubmit={create} className="space-y-2 rounded-lg border bg-white p-4" aria-label="新增評核">
          <h2 className="font-semibold">新增評核</h2>
          {templates.length === 0 && <p className="text-sm text-amber-700">還沒有評核範本，請先到「評核項目」載入預設範本或建立範本。</p>}
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-0.5 text-xs text-slate-500">範本
              <select required aria-label="範本" value={f.templateId} onChange={(e) => setF({ ...f, templateId: e.target.value })} className={`${inp} block`}>
                <option value="">選擇範本</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="space-y-0.5 text-xs text-slate-500">被評核人
              <select required aria-label="被評核人" value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })} className={`${inp} block`}>
                <option value="">選擇成員</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="space-y-0.5 text-xs text-slate-500">評核主管（可評分的人）
              <select aria-label="評核主管" value={f.raterId} onChange={(e) => setF({ ...f, raterId: e.target.value })} className={`${inp} block`}>
                <option value="">先不指定</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="space-y-0.5 text-xs text-slate-500">職級
              <input aria-label="職級" value={f.level} maxLength={40} onChange={(e) => setF({ ...f, level: e.target.value })} className={`${inp} block w-28`} />
            </label>
            <label className="space-y-0.5 text-xs text-slate-500">評核期間
              <input required aria-label="評核期間" value={f.period} maxLength={40} onChange={(e) => setF({ ...f, period: e.target.value })} className={`${inp} block w-32`} />
            </label>
            <button className="rounded bg-slate-900 px-4 py-1.5 text-sm text-white">建立並開始評分</button>
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </form>
      )}
      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="評核清單">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">評核清單</h2>
          <input type="search" aria-label="搜尋評核" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 姓名、範本、期間" className={`${inp} ml-auto w-48`} />
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 檔案下載 */}
          {manager && <a href="/api/perf/reviews/export" className="rounded border px-2 py-1 text-sm hover:bg-slate-50">⬇️ 匯出總表 CSV</a>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="評核">
            <thead><tr className="whitespace-nowrap text-left text-xs text-slate-500">{manager && <th className="py-1 pr-3">名次</th>}<th className="pr-3">評核期間</th><th className="pr-3">姓名</th><th className="pr-3">職級</th><th className="pr-3">範本</th><th className="pr-3">評核主管</th><th className="pr-3">狀態</th><th className="pr-3">已評</th><th className="pr-3 text-right">綜合得分</th><th>等第</th></tr></thead>
            <tbody>
              {shown.map((r, n) => (
                <Fragment key={r.id}>
                {(n === 0 || shown[n - 1].templateId !== r.templateId || shown[n - 1].period !== r.period) && (
                  <tr className="bg-slate-50 text-xs font-semibold text-slate-600" data-group={`${r.templateName} ${r.period}`}>
                    <td colSpan={manager ? 10 : 9} className="px-1 py-1">{r.templateName}　·　{r.period}　（同範本、同期間依綜合得分排序，{shown.filter((x) => x.templateId === r.templateId && x.period === r.period).length} 人）</td>
                  </tr>
                )}
                <tr className="border-t" data-review={r.employeeName}>
                  {manager && <td className="py-1.5 pr-3 font-semibold" data-col="rank">{r.rank ?? "—"}</td>}
                  <td className="py-1.5 pr-3">{r.period}</td>
                  <td className="pr-3 font-medium"><Link href={`/perf/review/${r.id}`} className="text-blue-700 hover:underline">{r.employeeName}</Link>{r.mine && <span className="ml-1 rounded bg-blue-50 px-1 text-xs text-blue-700">我</span>}{r.assignedToMe && <span className="ml-1 rounded bg-amber-50 px-1 text-xs text-amber-700">待我評</span>}</td>
                  <td className="pr-3">{r.level || "—"}</td>
                  <td className="pr-3">{r.templateName}</td>
                  <td className="pr-3">{r.raterName ?? "—"}</td>
                  <td className="pr-3">{r.status === "final" ? <span className="text-green-700">定稿</span> : "評核中"}</td>
                  <td className="pr-3">{r.progress}</td>
                  <td className="pr-3 text-right" data-col="total">{r.total ?? "—"}</td>
                  <td data-col="grade">{r.grade ?? "—"}</td>
                </tr>
                </Fragment>
              ))}
              {rows && shown.length === 0 && <tr><td colSpan={10} className="py-4 text-center text-slate-400">{manager ? "還沒有評核，從上面新增一份" : "目前沒有你可以看的評核（自己的結果要等主管定稿後才會出現）"}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <PerfTrend rows={rows ?? []} />
    </div>
  );
}
