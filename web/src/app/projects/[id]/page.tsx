import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { toDateOnly } from "@/lib/dates";
import { getCurrentUser } from "@/lib/auth";
import { canEdit, canManage, getRole, ROLE_LABEL } from "@/lib/permissions";
import { isBlocked } from "@/lib/dependencies";
import { listLabels } from "@/lib/labels";
import { listViews } from "@/lib/savedViews";
import { listTemplates } from "@/lib/templates";
import Board from "@/components/Board";
import StarButton from "@/components/StarButton";
import AgentChat from "@/components/AgentChat";
import Members from "@/components/Members";
import ProjectOverview from "@/components/ProjectOverview";
import ProjectImages from "@/components/ProjectImages";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;

  const role = await getRole(user.id, id);
  if (!role) notFound(); // 非成員看不到

  const project = await db.project.findUnique({
    where: { id },
    include: {
      tasks: {
        include: { assignee: true, blockedBy: { select: { blocker: { select: { status: true } } } }, labels: { select: { label: { select: { id: true, name: true, color: true } } } }, checklist: { select: { done: true } }, _count: { select: { comments: true, attachments: true } } },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      },
      members: { include: { user: { select: { id: true, name: true, email: true, lastSeenAt: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!project) notFound();

  const tasks = project.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    assignee: t.assignee?.name ?? null,
    assigneeId: t.assigneeId,
    dueDate: t.dueDate ? toDateOnly(t.dueDate) : null,
    repeat: t.repeat,
    estimateHours: t.estimateHours,
    updatedAt: t.updatedAt.toISOString(),
    actualHours: t.actualHours,
    blocked: t.status !== "done" && isBlocked(t.blockedBy.map((b) => b.blocker)),
    labels: t.labels.map((l) => l.label).sort((a, b) => a.name.localeCompare(b.name)),
    commentCount: t._count.comments,
    attachmentCount: t._count.attachments,
    checklist: { done: t.checklist.filter((c) => c.done).length, total: t.checklist.length },
  }));
  const labels = await listLabels(id);
  const views = await listViews(user.id, id);
  const templates = await listTemplates(id);
  const openBy = new Map<string, number>();
  for (const t of project.tasks) if (t.assigneeId && t.status !== "done") openBy.set(t.assigneeId, (openBy.get(t.assigneeId) ?? 0) + 1);
  // 只有擁有者會用到「加入成員」下拉：列出還沒加入這個專案的已註冊使用者
  const candidates = canManage(role)
    ? (await db.user.findMany({ where: { id: { notIn: project.members.map((m) => m.userId) } }, select: { id: true, name: true, email: true, jobFunction: true }, orderBy: [{ name: "asc" }, { email: "asc" }] }))
    : [];
  const members = project.members.map(({ user: { lastSeenAt, ...u }, role }) => ({ ...u, role, lastSeen: lastSeenAt ? lastSeenAt.toISOString() : null, open: openBy.get(u.id) ?? 0 }));
  const images = await db.projectImage.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, select: { id: true, filename: true } });

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <section className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div className="min-w-0 lg:shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{project.name}</h1>
            <StarButton projectId={project.id} initial={!!(await db.projectStar.findUnique({ where: { userId_projectId: { userId: user.id, projectId: id } }, select: { userId: true } }))} />
            {/* 電腦寬度：動態、行事曆、儀表板、週報、匯出入在左側選單（整合所有專案）；手機沒有側欄，維持單一專案的按鈕 */}
            <div className="contents md:hidden">
<Link href={`/projects/${project.id}/activity`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">📰 動態</Link>
            <Link href={`/projects/${project.id}/calendar`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">🗓️ 行事曆</Link>
            <Link href={`/projects/${project.id}/dashboard`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">📈 儀表板</Link>
            <Link href={`/projects/${project.id}/reports`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">📊 週報</Link>
            <a href={`/api/projects/${project.id}/export?format=csv`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">⬇️ 匯出 CSV</a>
            {canEdit(role) && <Link href={`/projects/${project.id}/import`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">⬆️ 匯入 CSV</Link>}
            <a href={`/api/projects/${project.id}/export?format=md`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">📝 匯出 Markdown</a>
            <a href={`/api/projects/${project.id}/export?format=json`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">💾 備份 JSON</a>
            </div>
            {role === "owner" && (
              <Link href={`/projects/${project.id}/settings`} className="rounded border bg-white px-2 py-0.5 text-sm hover:bg-slate-50">⚙️ 設定</Link>
            )}
          </div>
          {project.archivedAt && <p role="status" className="mb-1 rounded bg-slate-100 px-2 py-1 text-sm text-slate-600" data-testid="archived-banner">📦 這個專案已封存：不會再發出提醒、週報與風險提醒，資料完整保留。擁有者可以到「設定」取消封存。</p>}
          <p className="text-sm text-slate-500">我的角色：{ROLE_LABEL[role]}</p>
        </div>
        <ProjectOverview projectId={project.id} description={project.description} canEdit={role === "owner"} />
        </div>
        <Board
          projectId={project.id}
          tasks={tasks}
          labels={labels}
          views={views}
          templates={templates}
          canEdit={canEdit(role)}
          wipLimit={project.wipLimit}
          members={members.map((m) => ({ id: m.id, name: m.name }))}
          currentUserId={user.id}
        />
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <div className="min-w-0 xl:w-[28rem] xl:shrink-0">
            <Members projectId={project.id} members={members} canManage={canManage(role)} currentUserId={user.id} candidates={candidates} />
          </div>
          <div className="min-w-0 flex-1">
            <ProjectImages projectId={project.id} images={images} canEdit={canEdit(role)} />
          </div>
        </div>
      </section>
      <aside className="w-full lg:w-96">
        <AgentChat projectId={project.id} canEdit={canEdit(role)} />
      </aside>
    </div>
  );
}
