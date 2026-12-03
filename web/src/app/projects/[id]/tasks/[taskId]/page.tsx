import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { toDateOnly } from "@/lib/dates";
import { canEdit, getRole } from "@/lib/permissions";
import { getTaskDetail } from "@/lib/tasks";
import { listLabels } from "@/lib/labels";
import TaskDetail from "@/components/TaskDetail";

export const dynamic = "force-dynamic";

export default async function TaskPage({ params }: { params: Promise<{ id: string; taskId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id, taskId } = await params;

  // 非成員、或任務不屬於這個專案，一律 404
  const role = await getRole(user.id, id);
  const exists = await db.task.findFirst({ where: { id: taskId, projectId: id }, select: { id: true } });
  if (!role || !exists) notFound();

  const [task, project, members, labels, taskLabels, deps, projectTasks, watching] = await Promise.all([
    getTaskDetail(taskId),
    db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } }),
    db.projectMember.findMany({
      where: { projectId: id },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    listLabels(id),
    db.taskLabel.findMany({ where: { taskId }, select: { labelId: true } }),
    db.taskDependency.findMany({
      where: { OR: [{ taskId }, { blockerId: taskId }] },
      select: { taskId: true, blockerId: true, task: { select: { id: true, title: true, status: true } }, blocker: { select: { id: true, title: true, status: true } } },
    }),
    db.task.findMany({ where: { projectId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, title: true, status: true } }),
    db.taskWatch.findUnique({ where: { taskId_userId: { taskId, userId: user.id } }, select: { userId: true } }),
  ]);

  return (
    <TaskDetail
      project={project}
      currentUserId={user.id}
      canEdit={canEdit(role)}
      isOwner={role === "owner"}
      members={members.map((m) => m.user)}
      labels={labels}
      labelIds={taskLabels.map((l) => l.labelId)}
      blockers={deps.filter((d) => d.taskId === taskId).map((d) => d.blocker)}
      blocking={deps.filter((d) => d.blockerId === taskId).map((d) => d.task)}
      projectTasks={projectTasks}
      watching={!!watching}
      task={{
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        assigneeId: task.assigneeId,
        dueDate: task.dueDate ? toDateOnly(task.dueDate) : null,
        repeat: task.repeat,
        estimateHours: task.estimateHours,
        actualHours: task.actualHours,
        createdAt: task.createdAt.toISOString(),
      }}
      attachments={task.attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        mimeType: a.mimeType,
        size: a.size,
        uploader: a.uploader,
        createdAt: a.createdAt.toISOString(),
      }))}
      checklist={task.checklist.map((c) => ({ id: c.id, text: c.text, done: c.done }))}
      comments={task.comments.map((c) => ({
        id: c.id,
        body: c.body,
        author: c.author,
        createdAt: c.createdAt.toISOString(),
        edited: !!c.editedAt,
        pinned: !!c.pinnedAt,
        reactions: c.reactions.map((r) => ({ emoji: r.emoji, userId: r.userId, name: r.user.name })),
      }))}
      activities={task.activities.map((a) => ({
        id: a.id,
        actor: a.actor?.name ?? "已刪除的使用者",
        field: a.field,
        from: a.fromValue,
        to: a.toValue,
        viaAi: a.viaAi,
        createdAt: a.createdAt.toISOString(),
      }))}
    />
  );
}
