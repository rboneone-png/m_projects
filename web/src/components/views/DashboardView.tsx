import Link from "next/link";
import { db } from "@/lib/db";
import { getDashboard } from "@/lib/dashboard";
import { StatTiles, StatusChart, WeeklyChart, WorkloadChart, LabelsChart, DoneByMemberChart } from "@/components/DashboardCharts";
import RfqStats from "@/components/RfqStats";
import type { Scope } from "@/components/views/ActivityView";

/** 儀表板：單一專案或「所有專案」共用 */
export default async function DashboardView({ scope, filter }: { scope: Scope; filter?: React.ReactNode }) {
  const project = scope.project;
  const d = await getDashboard(scope.ids);
  const [projects, members] = await Promise.all([
    db.project.findMany({ where: { id: { in: scope.ids } }, select: { id: true, name: true, archivedAt: true }, orderBy: { name: "asc" } }),
    db.projectMember.findMany({ where: { projectId: { in: scope.ids } }, select: { userId: true, role: true, projectId: true, user: { select: { name: true } } } }),
  ]);
  // 接案人員＝專案裡角色是編輯者的成員；PM＝角色是檢視者的成員
  const roster = projects.map((p) => {
    const ms = members.filter((m) => m.projectId === p.id);
    const names = (role: string) => ms.filter((m) => m.role === role).map((m) => m.user.name).sort((x, y) => x.localeCompare(y));
    return { id: p.id, name: p.name, archived: !!p.archivedAt, contractors: names("editor"), pms: names("viewer") };
  });
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {project && (
        <nav className="text-sm text-slate-500">
          <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">📈 {project ? "專案儀表板" : "儀表板"}</h1>
        {project ? (
          <div className="flex gap-3 text-sm">
            {d.overdue > 0 && <Link href={`/projects/${project.id}?due=overdue`} className="text-slate-600 hover:underline">查看逾期任務 →</Link>}
            <Link href={`/projects/${project.id}/reports`} className="text-slate-600 hover:underline">AI 週報 →</Link>
          </div>
        ) : (
          <div className="flex gap-3 text-sm">
            {filter}
            {d.overdue > 0 && <Link href="/my-tasks" className="text-slate-600 hover:underline">查看我的任務 →</Link>}
          </div>
        )}
      </div>
      <StatTiles d={d} />
      <details className="rounded-lg border bg-white" data-testid="roster">
        <summary className="cursor-pointer select-none px-3 py-2 font-semibold">👥 人員與專案清單 <span className="font-normal text-slate-500">（{roster.length} 個專案）</span></summary>
        <div className="overflow-x-auto border-t p-3">
          <table className="w-full text-sm" aria-label="人員與專案清單">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-3">專案名稱</th><th className="px-3">接案人員</th><th className="pl-3">PM</th></tr></thead>
            <tbody>
              {roster.map((p) => (
                <tr key={p.id} className="border-t align-top">
                  <td className="py-1.5 pr-3"><Link href={`/projects/${p.id}`} className="text-blue-700 hover:underline">{p.name}</Link>{p.archived && <span className="ml-1 text-xs text-slate-400">已封存</span>}</td>
                  <td className="px-3 py-1.5" data-col="contractors">{p.contractors.join("、") || <span className="text-slate-300">—</span>}</td>
                  <td className="py-1.5 pl-3" data-col="pm">{p.pms.join("、") || <span className="text-slate-300">—</span>}</td>
                </tr>
              ))}
              {roster.length === 0 && <tr><td colSpan={3} className="py-3 text-center text-slate-400">沒有專案</td></tr>}
            </tbody>
          </table>
        </div>
      </details>
      {!project && <RfqStats />}
      <div className="grid gap-4 md:grid-cols-2">
        <StatusChart d={d} />
        <WorkloadChart d={d} />
        <LabelsChart d={d} />
        <DoneByMemberChart d={d} />
      </div>
      <WeeklyChart d={d} />
    </div>
  );
}
