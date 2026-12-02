import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canEdit, getRole } from "@/lib/permissions";
import { parseStats } from "@/lib/reports";
import Reports from "@/components/Reports";
import { weeklyReportSchedule } from "@/lib/weeklyReports";
import { reminderTimeZone } from "@/lib/reminders";

const DAYS = ["日", "一", "二", "三", "四", "五", "六"];
function scheduleText() {
  const s = weeklyReportSchedule();
  if (s.weekday === "off") return "（伺服器已關閉自動週報）";
  const when = s.weekday === "daily" ? "每天" : `每週${DAYS[s.weekday]}`;
  return `${when} ${s.hour}:00 後（${reminderTimeZone()}）`;
}

export const dynamic = "force-dynamic";
export const metadata = { title: "專案週報 · M Projects" };

export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const role = await getRole(user.id, id);
  if (!role) notFound();

  const [project, reports] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, weeklyReport: true, dailyRisk: true } }),
    db.projectReport.findMany({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { createdBy: { select: { name: true } } },
    }),
  ]);

  return (
    <Reports
      project={project}
      canGenerate={canEdit(role)}
      isOwner={role === "owner"}
      schedule={scheduleText()}
      reports={reports.map((r) => ({
        id: r.id,
        content: r.content,
        stats: parseStats(r.stats),
        createdAt: r.createdAt.toISOString(),
        createdBy: r.createdBy?.name ?? null,
        auto: r.auto,
        kind: r.kind,
      }))}
    />
  );
}
