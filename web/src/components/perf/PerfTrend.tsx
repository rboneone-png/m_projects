"use client";
import { useMemo, useState } from "react";

type R = { employeeName: string; templateName: string; period: string; status: string; total: number | null; grade: string | null };

/** 歷年趨勢：選一位成員，看他各期間（只算已定稿）的綜合得分變化 */
export default function PerfTrend({ rows }: { rows: R[] }) {
  const final = useMemo(() => rows.filter((r) => r.status === "final" && r.total != null), [rows]);
  const names = useMemo(() => [...new Set(final.map((r) => r.employeeName))].sort((a, b) => a.localeCompare(b, "zh-Hant")), [final]);
  const [pick, setPick] = useState("");
  const name = names.includes(pick) ? pick : names[0] ?? "";
  if (names.length === 0) return null;
  const pts = final.filter((r) => r.employeeName === name).sort((a, b) => a.period.localeCompare(b.period, "zh-Hant"));
  const W = 560, H = 160, PX = 36, PY = 16;
  const x = (i: number) => (pts.length === 1 ? W / 2 : PX + (i * (W - PX * 2)) / (pts.length - 1));
  const y = (v: number) => PY + ((100 - v) * (H - PY * 2)) / 100;
  return (
    <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="歷年趨勢" data-testid="perf-trend">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">歷年趨勢</h2>
        <select aria-label="趨勢成員" value={name} onChange={(e) => setPick(e.target.value)} className="rounded border bg-white px-2 py-1 text-sm">
          {names.map((n) => <option key={n}>{n}</option>)}
        </select>
        <span className="text-xs text-slate-500">只計已定稿的評核</span>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full min-w-[320px] max-w-xl" role="img" aria-label={`${name} 的得分趨勢`}>
          {[0, 50, 100].map((g) => (
            <g key={g}>
              <line x1={PX} x2={W - PX} y1={y(g)} y2={y(g)} stroke="#e2e8f0" />
              <text x={PX - 6} y={y(g) + 3} textAnchor="end" fontSize="10" fill="#64748b">{g}</text>
            </g>
          ))}
          {pts.length > 1 && <polyline fill="none" stroke="#0f172a" strokeWidth="2" points={pts.map((p, i) => `${x(i)},${y(p.total!)}`).join(" ")} />}
          {pts.map((p, i) => (
            <g key={`${p.period}-${p.templateName}-${i}`}>
              <circle cx={x(i)} cy={y(p.total!)} r="4" fill="#0f172a" />
              <text x={x(i)} y={y(p.total!) - 8} textAnchor="middle" fontSize="10" fill="#0f172a">{p.total}</text>
              <text x={x(i)} y={H - 2} textAnchor="middle" fontSize="10" fill="#64748b">{p.period}</text>
            </g>
          ))}
        </svg>
      </div>
      <table className="text-sm">
        <tbody>
          {pts.map((p, i) => (
            <tr key={i} data-col="trend-row"><td className="pr-4 text-slate-500">{p.period}</td><td className="pr-4">{p.templateName}</td><td className="pr-4 font-medium">{p.total}</td><td>{p.grade ?? ""}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
