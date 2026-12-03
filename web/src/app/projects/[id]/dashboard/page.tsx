import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import { getDashboard } from "@/lib/dashboard";
import { StatTiles, StatusChart, WeeklyChart, WorkloadChart, LabelsChart, DoneByMemberChart } from "@/components/DashboardCharts";

export const dynamic = "force-dynamic";
export const metadata = { title: "專案儀表板 · M Projects" };

export default async function DashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!(await getRole(user.id, id))) notFound(); // 非成員看不到

  const [project, d] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } }),
    getDashboard(id),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">📈 專案儀表板</h1>
        <div className="flex gap-3 text-sm">
          {d.overdue > 0 && (
            <Link href={`/projects/${project.id}?due=overdue`} className="text-slate-600 hover:underline">查看逾期任務 →</Link>
          )}
          <Link href={`/projects/${project.id}/reports`} className="text-slate-600 hover:underline">AI 週報 →</Link>
        </div>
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
