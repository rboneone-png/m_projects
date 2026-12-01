import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { assertMember, PermissionError, requireRole, requireTaskRole } from "@/lib/permissions";

// AI 只能「提出」寫入動作；使用者按確認後才由這裡真正執行。
export const CreateTaskInput = z.object({
  projectId: z.string().describe("專案 ID"),
  title: z.string().min(1).describe("任務標題"),
  description: z.string().optional().describe("任務描述"),
  priority: z.enum(["low", "medium", "high"]).optional(),
  assigneeId: z.string().optional().describe("負責成員的使用者 ID（需為專案成員）"),
  dueDate: z.string().optional().describe("截止日 ISO 格式，例如 2027-01-15"),
});

export const UpdateTaskInput = z.object({
  taskId: z.string().describe("任務 ID"),
  title: z.string().optional(),
  status: z.enum(["todo", "in_progress", "done"]).optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional(),
});

export type ActionType = "create_task" | "update_task";

export async function proposeAction(
  userId: string,
  projectId: string,
  type: ActionType,
  payload: unknown,
  summary: string,
) {
  return db.pendingAction.create({
    data: { userId, projectId, type, payload: JSON.stringify(payload), summary },
  });
}

const toDate = (s?: string) => (s ? new Date(s) : undefined);

async function loadOwnPending(id: string, userId: string) {
  const action = await db.pendingAction.findUnique({ where: { id } });
  // 只有提出者本人能處理，別人的動作一律當作不存在
  if (!action || action.userId !== userId) throw new PermissionError("找不到此動作", 404);
  if (action.status !== "pending") throw new PermissionError("此動作已處理", 403);
  return action;
}

/** 執行時重新檢查權限：提出後角色可能被降級或移除 */
export async function executeAction(id: string, userId: string) {
  const action = await loadOwnPending(id, userId);
  const raw = JSON.parse(action.payload);

  if (action.type === "create_task") {
    const p = CreateTaskInput.parse(raw);
    await requireRole(userId, p.projectId, "editor");
    if (p.assigneeId) await assertMember(p.projectId, p.assigneeId);
    await db.task.create({ data: { ...p, description: p.description ?? "", dueDate: toDate(p.dueDate) } });
  } else if (action.type === "update_task") {
    const { taskId, dueDate, ...rest } = UpdateTaskInput.parse(raw);
    const task = await requireTaskRole(userId, taskId, "editor");
    if (rest.assigneeId) await assertMember(task.projectId, rest.assigneeId);
    await db.task.update({ where: { id: taskId }, data: { ...rest, dueDate: toDate(dueDate) } });
  } else {
    throw new PermissionError(`未知動作類型：${action.type}`, 403);
  }
  return db.pendingAction.update({ where: { id }, data: { status: "approved" } });
}

export async function rejectAction(id: string, userId: string) {
  await loadOwnPending(id, userId);
  return db.pendingAction.update({ where: { id }, data: { status: "rejected" } });
}
