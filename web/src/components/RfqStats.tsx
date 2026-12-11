"use client";
import { useEffect, useState } from "react";

type Summary = { id: string; createdAt: string; startDate: string; status: string; customer: string; industry: string; evaluator: string; sales: string };
const inp = "rounded border bg-white px-2 py-1 text-sm";
/** RFQ 所屬年度：有開始日用開始日的年，沒有就用建立日的年 */
const yearOf = (r: Summary) => (r.startDate || r.createdAt).slice(0, 4);
type Dim = "evaluator" | "sales" | "customer" | "industry";
const DIMS: [Dim, string][] = [["evaluator", "評估人員"], ["sales", "業務"], ["customer", "客戶"], ["industry", "產業"]];
type Stat = { name: string; total: number; open: number; awarded: number };
/** 統計：依評估人員／業務／客戶／產業分組，每張 RFQ 在一個維度只算一次，沒填歸「（未填）」（人員維度則不列入）；範圍是起迄年度（含），空白代表不限 */
function memberStats(rows: Summary[], from: string, to: string, dim: Dim) {
  const inRange = rows.filter((r) => (!from || yearOf(r) >= from) && (!to || yearOf(r) <= to));
  const map = new Map<string, Stat>();
  let unassigned = 0;
  for (const r of inRange) {
    const v = r[dim];
    if (!v && (dim === "evaluator" || dim === "sales")) { unassigned++; continue; }
    const name = v || "（未填）";
    const st = map.get(name) ?? map.set(name, { name, total: 0, open: 0, awarded: 0 }).get(name)!;
    st.total++;
    if (r.status === "awarded") st.awarded++; else if (r.status !== "closed") st.open++;
  }
  const stats = [...map.values()].sort((x, y) => y.total - x.total || x.name.localeCompare(y.name, "zh-Hant"));
  return { stats, rfqCount: inRange.length, unassigned };
}


/** RFQ 統計（放在儀表板）：自己向 /api/rfq 取得這個人看得到的 RFQ */
export default function RfqStats() {
  const [list, setList] = useState<Summary[] | null>(null);
  // 預設統計當年度（起迄都是今年）
  const thisYear = String(new Date().getFullYear());
  const [yFrom, setYFrom] = useState(thisYear);
  const [yTo, setYTo] = useState(thisYear);
  const [dim, setDim] = useState<Dim>("evaluator");
  useEffect(() => {
    fetch("/api/rfq").then((r) => (r.ok ? r.json() : [])).then(setList).catch(() => setList([]));
  }, []);
  const years = [...new Set([thisYear, ...(list ?? []).map(yearOf)])].sort();
  const { stats, rfqCount, unassigned } = memberStats(list ?? [], yFrom, yTo, dim);
  const dimLabel = DIMS.find(([k]) => k === dim)![1];
  return (
    <details className="rounded-lg border bg-white text-sm" data-testid="rfq-stats">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold">📊 統計 <span className="font-normal text-slate-500">（依評估人員、業務、客戶、產業；可設定年度範圍）</span></summary>
      <div className="space-y-2 border-t p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span>統計依</span>
          <select aria-label="統計維度" value={dim} onChange={(e) => setDim(e.target.value as Dim)} className={inp}>{DIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span>統計年度</span>
          <select aria-label="統計起年" value={yFrom} onChange={(e) => setYFrom(e.target.value)} className={inp}><option value="">不限</option>{years.map((y) => <option key={y} value={y}>{y} 年</option>)}</select>
          <span>～</span>
          <select aria-label="統計迄年" value={yTo} onChange={(e) => setYTo(e.target.value)} className={inp}><option value="">不限</option>{years.map((y) => <option key={y} value={y}>{y} 年</option>)}</select>
          <span className="text-xs text-slate-500" data-testid="rfq-stats-summary">範圍內共 {rfqCount} 張 RFQ{unassigned > 0 && `（${unassigned} 張沒有填${dimLabel}）`}；年度以開始日為準，沒填開始日用建立日</span>
        </div>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="overflow-x-auto lg:w-[28rem] lg:shrink-0">
          <table className="w-full" aria-label={`${dimLabel}統計`}>
            <thead><tr className="whitespace-nowrap text-left text-xs text-slate-500">
              {[dimLabel, "RFQ 合計", "詢價中", "已決標"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}
            </tr></thead>
            <tbody>
              {stats.map((m) => (
                <tr key={m.name} className="border-t" data-member={m.name}>
                  <td className="px-3 py-1.5 font-medium">{m.name}</td>
                  <td className="px-3 text-right font-semibold" data-col="total">{m.total}</td>
                  <td className="px-3 text-right" data-col="open">{m.open}</td>
                  <td className="px-3 text-right" data-col="awarded">{m.awarded}</td>
                </tr>
              ))}
              {stats.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">這個年度範圍沒有可統計的 RFQ</td></tr>}
            </tbody>
          </table>
        </div>
        {stats.length > 0 && (
          <div className="min-w-0 flex-1 space-y-1 lg:pt-8" role="img" aria-label={`${dimLabel} RFQ 合計橫向長條圖`} data-testid="rfq-stats-chart">
            <div className="text-xs font-semibold text-slate-500">{dimLabel} RFQ 合計</div>
            {stats.map((m) => (
              <div key={m.name} className="flex items-center gap-2 text-xs" data-bar={m.name}>
                <span className="w-24 shrink-0 truncate text-right" title={m.name}>{m.name}</span>
                <div className="h-4 flex-1 rounded bg-slate-100"><div className="h-4 rounded bg-blue-500" style={{ width: `${(m.total / stats[0].total) * 100}%` }} /></div>
                <span className="w-8 font-semibold">{m.total}</span>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>
    </details>
  );
}
