import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { mechScope } from "@/lib/mech/access";
import { db } from "@/lib/db";
import { loadStages } from "@/lib/mech/data";
import { light, remainText } from "@/lib/mech/gate";
import { addDays } from "@/lib/dates";
import { mechToday } from "@/lib/mech/service";
import { loadSettings } from "@/lib/mech/settings";

export const metadata = { title: "總覽 · 機構專案" };

export default async function MechOverview() {
  const scope = await mechScope((await getCurrentUser())!);
  const [stages, projects, changes] = await Promise.all([
    loadStages(),
    db.mechProject.findMany({ where: scope, orderBy: { code: "asc" } }),
    db.mechChange.findMany({ where: { project: scope }, select: { projectId: true, status: true } }),
  ]);
  const cfg = await loadSettings();
  const today = mechToday();
  const act = projects.filter((p) => p.status !== "已完成");
  const nr = act.filter((p) => light(p.due, p.status, today, cfg.yellow) === "red").length;
  const ny = act.filter((p) => light(p.due, p.status, today, cfg.yellow) === "yellow").length;
  const pending = changes.filter((c) => c.status === "待核准").length;

  // 人員負荷：進行中／等待外部的案子，PM 與負責人各算一次
  const load = new Map<string, number>();
  for (const p of projects.filter((x) => x.status === "進行中" || x.status === "等待外部")) {
    for (const n of [p.pm, p.owner]) if (n) load.set(n, (load.get(n) ?? 0) + 1);
  }
  const overloaded = [...load.values()].filter((n) => n > cfg.overload).length;

  const attention = act
    .filter((p) => ["red", "yellow"].includes(light(p.due, p.status, today, cfg.yellow)) || p.status === "等待外部")
    .sort((a, b) => a.due.localeCompare(b.due));
  const weekEnd = addDays(today, 7);
  const dueWeek = act.filter((p) => p.due && p.due >= today && p.due <= weekEnd).sort((a, b) => a.due.localeCompare(b.due));
  const byGrade = (["A", "B", "C"] as const).map((g) => ({ g, n: act.filter((p) => p.grade === g).length }));
  const overdueTop = act
    .filter((p) => p.due && p.due < today)
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 5);
  const maxStage = Math.max(1, ...stages.map((s) => act.filter((p) => p.stage === s.idx).length));
  const byProject = new Map<string, number>();
  for (const c of changes) byProject.set(c.projectId, (byProject.get(c.projectId) ?? 0) + 1);
  const top = [...byProject.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ p: projects.find((x) => x.id === id), n }));
  const stageName = (i: number) => { const s = stages.find((x) => x.idx === i); return s ? `${s.code} ${s.name}` : String(i); };

  const kpi = (label: string, value: number, tone = "") => (
    <div className="rounded-lg border bg-white px-4 py-3" data-testid="kpi">
      <div className={`font-mono text-2xl ${tone}`}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {kpi("進行中案子", act.length)}
        {kpi("紅燈（已逾期）", nr, nr ? "text-red-600" : "")}
        {kpi("黃燈（即將到期）", ny, ny ? "text-amber-600" : "")}
        {kpi("待核准變更", pending)}
        {kpi("超載人員", overloaded, overloaded ? "text-red-600" : "")}
      </div>

      <section className="rounded-lg border bg-white p-4" aria-label="需要關注的案子">
        <h2 className="mb-2 font-semibold">需要關注的案子</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="p-1">編號</th><th>名稱</th><th>階段</th><th>負責人</th><th>預計完成</th><th>狀態</th></tr></thead>
            <tbody data-testid="attention">
              {attention.map((p) => {
                const l = light(p.due, p.status, today, cfg.yellow);
                return (
                  <tr key={p.id} className="border-t">
                    <td className="p-1 font-mono"><Link href={`/mech/${p.id}`} className="hover:underline">{p.code}</Link></td>
                    <td>{p.name}</td><td>{stageName(p.stage)}</td><td>{p.owner || "-"}</td>
                    <td className="font-mono">{p.due.replace(/-/g, "/")}</td>
                    <td>{l && <span className={`rounded-full px-2 text-xs ${l === "red" ? "bg-red-100 text-red-700" : l === "yellow" ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}`}>{remainText(p.due, p.status, today)}</span>} {p.status !== "進行中" && <span className="rounded-full border px-2 text-xs text-slate-500">{p.status}</span>}</td>
                  </tr>
                );
              })}
              {attention.length === 0 && <tr><td colSpan={6} className="p-3 text-center text-slate-400">目前沒有紅黃燈或等待外部的案子</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="本週到期">
        <h2 className="mb-2 font-semibold">本週到期（7 天內）</h2>
        <ul className="space-y-1 text-sm" data-testid="due-week">
          {dueWeek.map((p) => <li key={p.id}><span className="font-mono text-slate-500">{p.due.replace(/-/g, "/")}</span> <Link href={`/mech/${p.id}`} className="hover:underline">{p.code} {p.name}</Link> <span className="text-xs text-slate-500">{p.owner || p.pm}</span></li>)}
          {dueWeek.length === 0 && <li className="text-slate-400">未來 7 天沒有到期的案子</li>}
        </ul>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border bg-white p-4" aria-label="各等級案數">
          <h2 className="mb-2 font-semibold">各等級案數（進行中）</h2>
          <div className="flex gap-3" data-testid="grade-counts">
            {byGrade.map(({ g, n }) => <div key={g} className="rounded border px-4 py-2 text-center"><div className="font-mono text-xl">{n}</div><div className="text-xs text-slate-500">{g} 級</div></div>)}
          </div>
        </section>
        <section className="rounded-lg border bg-white p-4" aria-label="逾期最久的案子">
          <h2 className="mb-2 font-semibold">逾期最久的案子</h2>
          <ul className="space-y-1 text-sm" data-testid="overdue-top">
            {overdueTop.map((p) => <li key={p.id}><Link href={`/mech/${p.id}`} className="hover:underline">{p.code} {p.name}</Link> <span className="text-xs text-red-600">{remainText(p.due, p.status, today)}</span></li>)}
            {overdueTop.length === 0 && <li className="text-slate-400">沒有逾期的案子</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border bg-white p-4" aria-label="各階段案數">
          <h2 className="mb-2 font-semibold">各階段案數</h2>
          {stages.map((s) => {
            const n = act.filter((p) => p.stage === s.idx).length;
            return (
              <div key={s.idx} className="mb-1.5 grid grid-cols-[9rem_1fr_1.5rem] items-center gap-2 text-sm" data-testid="stage-count">
                <span className="truncate">{s.code} {s.name}</span>
                <div className="h-2.5 overflow-hidden rounded border bg-slate-100"><div className="h-full bg-blue-600" style={{ width: `${(n / maxStage) * 100}%` }} /></div>
                <span className="font-mono">{n}</span>
              </div>
            );
          })}
        </section>
        <section className="rounded-lg border bg-white p-4" aria-label="變更次數最多的案子">
          <h2 className="mb-1 font-semibold">變更次數最多的案子</h2>
          <p className="mb-2 text-xs text-slate-500">變更多代表前期需求沒問清楚，可回頭檢討源頭。</p>
          {top.map(({ p, n }) => (
            <div key={p?.id} className="flex justify-between text-sm" data-testid="top-change"><span>{p?.code} {p?.name}</span><span className="font-mono">{n}</span></div>
          ))}
          {top.length === 0 && <div className="text-center text-sm text-slate-400">尚無變更紀錄</div>}
        </section>
      </div>
    </div>
  );
}
