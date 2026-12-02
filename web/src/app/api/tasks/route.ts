import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { createTask, updateTask } from "@/lib/tasks";
import { MAX_LABELS_PER_TASK } from "@/lib/labels";
import { parseQuickAdd } from "@/lib/quickAdd";
import { todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";

// 新增任務。quick: true（看板的新增欄）會解析標題裡的 !優先級 @負責人 #標籤 與日期詞；API、MCP、AI 不受影響
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const projectId = str(body.projectId);
  if (!projectId) return NextResponse.json({ error: "projectId 必填" }, { status: 400 });
  await requireRole(user.id, projectId, "editor");
  const actor = { userId: user.id, name: user.name };
  if (body.quick !== true) return NextResponse.json(await createTask(projectId, { title: str(body.title) }, actor));

  const [members, labels] = await Promise.all([
    db.projectMember.findMany({ where: { projectId }, select: { user: { select: { id: true, name: true } } } }),
    db.label.findMany({ where: { projectId }, select: { id: true, name: true } }),
  ]);
  const q = parseQuickAdd(str(body.title), { members: members.map((m) => m.user), labels, today: todayIn(reminderTimeZone()), maxLabels: MAX_LABELS_PER_TASK });
  const task = await createTask(projectId, { title: q.title, priority: q.priority, assigneeId: q.assigneeId, dueDate: q.dueDate }, actor);
  if (q.labelIds.length) await updateTask(task.id, { labelIds: q.labelIds }, actor);
  return NextResponse.json(task);
});
