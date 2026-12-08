import Link from "next/link";
import { getDashboard } from "@/lib/dashboard";
import { StatTiles, StatusChart, WeeklyChart, WorkloadChart, LabelsChart, DoneByMemberChart } from "@/components/DashboardCharts";
import type { Scope } from "@/components/views/ActivityView";

/** 儀表板：單一專案或「所有專案」共用 */
export default async function DashboardView({ scope }: { scope: Scope }) {
  const project = scope.project;
  const d = await getDashboard(scope.ids);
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
            <span className="text-slate-500">合計你參與的所有專案</span>
            {d.overdue > 0 && <Link href="/my-tasks" className="text-slate-600 hover:underline">查看我的任務 →</Link>}
          </div>
        )}
      </div>
      <StatTiles d={d} />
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
