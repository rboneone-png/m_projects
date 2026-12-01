import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { PermissionError, requireRole, requireTaskRole } from "@/lib/permissions";
import { createTask, normalizeDue, TaskPatch, updateTask } from "@/lib/tasks";
import { addItems, CHECKLIST_LIMITS } from "@/lib/checklist";

// AI 只能「提出」寫入動作；使用者按確認後才由這裡真正執行。
const ChecklistTexts = z
  .array(z.string().trim().min(1).max(CHECKLIST_LIMITS.text))
  .min(1)
  .max(CHECKLIST_LIMITS.perRequest)
  .describe(`檢查清單項目（每項一個具體步驟，最多 ${CHECKLIST_LIMITS.perRequest} 項）`);

export const CreateTaskInput = z.object({
  projectId: z.string().describe("專案 ID"),
  title: z.string().min(1).describe("任務標題"),
  description: z.string().optional().describe("任務描述（可用 Markdown）"),
  priority: z.enum(["low", "medium", "high"]).optional(),
  assigneeId: z.string().optional().describe("負責成員的使用者 ID（需為專案成員）"),
  dueDate: z.string().optional().describe("截止日，格式 YYYY-MM-DD，例如 2027-01-15"),
  checklist: ChecklistTexts.optional(),
});

export const AddChecklistInput = z.object({
  taskId: z.string().describe("任務 ID"),
  items: ChecklistTexts,
});

export const UpdateTaskInput = z.object({
  taskId: z.string().describe("任務 ID"),
  title: z.string().optional(),
  description: z.string().optional().describe("新的任務描述（可用 Markdown）"),
  status: z.enum(["todo", "in_progress", "done"]).optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional().describe("截止日，格式 YYYY-MM-DD"),
});

export type ActionType = "create_task" | "update_task" | "add_checklist";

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

  // 和使用者手動操作走同一套邏輯：驗證欄位、檢查負責人是成員、記錄活動（標示透過 AI）
  const me = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
  const actor = { userId, name: me.name, viaAi: true };
  if (action.type === "create_task") {
    const { projectId, dueDate, checklist, ...p } = CreateTaskInput.parse(raw);
    await requireRole(userId, projectId, "editor");
    const task = await createTask(projectId, { ...p, dueDate: normalizeDue(dueDate) }, actor);
    if (checklist) await addItems(task.id, checklist, actor);
  } else if (action.type === "update_task") {
    const { taskId, dueDate, ...rest } = UpdateTaskInput.parse(raw);
    await requireTaskRole(userId, taskId, "editor");
    await updateTask(taskId, TaskPatch.parse({ ...rest, dueDate: normalizeDue(dueDate) }), actor);
  } else if (action.type === "add_checklist") {
    const { taskId, items } = AddChecklistInput.parse(raw);
    await requireTaskRole(userId, taskId, "editor");
    await addItems(taskId, items, actor);
  } else {
    throw new PermissionError(`未知動作類型：${action.type}`, 403);
  }
  return db.pendingAction.update({ where: { id }, data: { status: "approved" } });
}

export async function rejectAction(id: string, userId: string) {
  await loadOwnPending(id, userId);
  return db.pendingAction.update({ where: { id }, data: { status: "rejected" } });
}
