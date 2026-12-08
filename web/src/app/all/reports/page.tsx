import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { allScope } from "@/lib/myProjects";
import { parseStats } from "@/lib/reports";
import ProjectScopeSelect from "@/components/ProjectScopeSelect";
import Markdown from "@/components/Markdown";
import LocalTime from "@/components/LocalTime";

export const dynamic = "force-dynamic";
export const metadata = { title: "週報 · M Projects" };

/** 所有專案的週報：每個專案最近一份，由新到舊；要產生新的或看歷史，進該專案的週報頁 */
export default async function AllReportsPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { ids, projects: mine, selected } = await allScope(user.id, (await searchParams).project);
  const projects = await db.project.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, reports: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, content: true, stats: true, createdAt: true, kind: true } } },
    orderBy: { name: "asc" },
  });
  const withReport = projects.filter((p) => p.reports.length > 0).sort((a, b) => +b.reports[0].createdAt - +a.reports[0].createdAt);
  const without = projects.filter((p) => p.reports.length === 0);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">📊 週報（所有專案）</h1>
      <ProjectScopeSelect projects={mine} selected={selected} />
      <p className="text-sm text-slate-500">每個專案最近的一份報告；要產生新的週報或看歷史，點專案名稱進入該專案的週報。</p>
      {withReport.map((p) => {
        const r = p.reports[0];
        const st = parseStats(r.stats);
        return (
          <section key={p.id} aria-label={p.name} className="space-y-2 rounded-lg border bg-white p-3" data-testid="all-report">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/projects/${p.id}/reports`} className="font-semibold text-blue-700 hover:underline">{p.name}</Link>
              <span className="text-xs text-slate-500">完成 {st.completedThisWeek} · 逾期 {st.overdue} · <LocalTime iso={r.createdAt.toISOString()} /></span>
            </div>
            <Markdown>{r.content}</Markdown>
          </section>
        );
      })}
      {withReport.length === 0 && <p className="rounded-lg border bg-white px-3 py-6 text-center text-slate-400">還沒有任何週報</p>}
      {without.length > 0 && (
        <p className="text-sm text-slate-500">
          還沒有週報的專案：{without.map((p, i) => (
            <span key={p.id}>{i > 0 && "、"}<Link href={`/projects/${p.id}/reports`} className="text-blue-700 hover:underline">{p.name}</Link></span>
          ))}
        </p>
      )}
    </div>
  );
}
