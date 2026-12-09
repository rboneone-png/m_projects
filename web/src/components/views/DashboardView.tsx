import Link from "next/link";
import { db } from "@/lib/db";
import { getDashboard } from "@/lib/dashboard";
import { toDateOnly, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import { StatTiles, StatusChart, WeeklyChart, WorkloadChart, LabelsChart, DoneByMemberChart } from "@/components/DashboardCharts";
import type { Scope } from "@/components/views/ActivityView";

/** 儀表板：單一專案或「所有專案」共用 */
export default async function DashboardView({ scope, filter }: { scope: Scope; filter?: React.ReactNode }) {
  const project = scope.project;
  const d = await getDashboard(scope.ids);
  const today = todayIn(reminderTimeZone());
  const [projects, tasks, members] = await Promise.all([
    db.project.findMany({ where: { id: { in: scope.ids } }, select: { id: true, name: true, archivedAt: true }, orderBy: { name: "asc" } }),
    db.task.findMany({ where: { projectId: { in: scope.ids } }, select: { projectId: true, status: true, dueDate: true, assigneeId: true } }),
    db.projectMember.findMany({ where: { projectId: { in: scope.ids } }, select: { userId: true, role: true, projectId: true, user: { select: { name: true } } } }),
  ]);
  const overdue = (t: (typeof tasks)[number]) => t.status !== "done" && !!t.dueDate && toDateOnly(t.dueDate) < today;
  const projectRows = projects.map((p) => {
    const ts = tasks.filter((t) => t.projectId === p.id);
    return { id: p.id, name: p.name, archived: !!p.archivedAt, members: members.filter((m) => m.projectId === p.id).length, open: ts.filter((t) => t.status !== "done").length, overdue: ts.filter(overdue).length, done: ts.filter((t) => t.status === "done").length };
  });
  const people = [...new Map(members.map((m) => [m.userId, m.user.name])).entries()]
    .map(([id, name]) => {
      const mine = tasks.filter((t) => t.assigneeId === id);
      return { id, name, projects: members.filter((m) => m.userId === id).length, open: mine.filter((t) => t.status !== "done").length, overdue: mine.filter(overdue).length, done: mine.filter((t) => t.status === "done").length };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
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
      <div className="grid gap-4 md:grid-cols-2">
        <StatusChart d={d} />
        <WorkloadChart d={d} />
        <LabelsChart d={d} />
        <DoneByMemberChart d={d} />
      </div>
      <WeeklyChart d={d} />
      <details className="rounded-lg border bg-white" data-testid="roster">
        <summary className="cursor-pointer select-none px-3 py-2 font-semibold">👥 人員與專案清單 <span className="font-normal text-slate-500">（{people.length} 人、{projectRows.length} 個專案）</span></summary>
        <div className="grid gap-4 border-t p-3 md:grid-cols-2">
          <section aria-label="專案清單" className="overflow-x-auto">
            <h2 className="mb-1 text-sm font-semibold">專案</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2">專案</th><th className="px-2 text-right">成員</th><th className="px-2 text-right">未完成</th><th className="px-2 text-right">逾期</th><th className="pl-2 text-right">完成</th></tr></thead>
              <tbody>
                {projectRows.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-1 pr-2"><Link href={`/projects/${p.id}`} className="text-blue-700 hover:underline">{p.name}</Link>{p.archived && <span className="ml-1 text-xs text-slate-400">已封存</span>}</td>
                    <td className="px-2 text-right">{p.members}</td><td className="px-2 text-right">{p.open}</td>
                    <td className={`px-2 text-right ${p.overdue > 0 ? "text-red-600" : ""}`}>{p.overdue}</td><td className="pl-2 text-right">{p.done}</td>
                  </tr>
                ))}
                {projectRows.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-400">沒有專案</td></tr>}
              </tbody>
            </table>
          </section>
          <section aria-label="人員清單" className="overflow-x-auto">
            <h2 className="mb-1 text-sm font-semibold">人員</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2">人員</th><th className="px-2 text-right">專案</th><th className="px-2 text-right">未完成</th><th className="px-2 text-right">逾期</th><th className="pl-2 text-right">完成</th></tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-1 pr-2">{p.name}</td><td className="px-2 text-right">{p.projects}</td><td className="px-2 text-right">{p.open}</td>
                    <td className={`px-2 text-right ${p.overdue > 0 ? "text-red-600" : ""}`}>{p.overdue}</td><td className="pl-2 text-right">{p.done}</td>
                  </tr>
                ))}
                {people.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-400">沒有人員</td></tr>}
              </tbody>
            </table>
          </section>
        </div>
      </details>
    </div>
  );
}
