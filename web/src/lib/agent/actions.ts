import { z } from "zod/v4";
import { db } from "@/lib/db";

// AI 只能「提出」寫入動作；使用者按確認後才由這裡真正執行。
export const CreateTaskInput = z.object({
  projectId: z.string().describe("專案 ID"),
  title: z.string().min(1).describe("任務標題"),
  description: z.string().optional().describe("任務描述"),
  priority: z.enum(["low", "medium", "high"]).optional(),
  assigneeId: z.string().optional().describe("負責成員 ID"),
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

export async function proposeAction(type: ActionType, payload: unknown, summary: string) {
  return db.pendingAction.create({
    data: { type, payload: JSON.stringify(payload), summary },
  });
}

const toDate = (s?: string) => (s ? new Date(s) : undefined);

export async function executeAction(id: string) {
  const action = await db.pendingAction.findUnique({ where: { id } });
  if (!action || action.status !== "pending") throw new Error("動作不存在或已處理");

  const raw = JSON.parse(action.payload);
  if (action.type === "create_task") {
    const p = CreateTaskInput.parse(raw);
    await db.task.create({
      data: { ...p, description: p.description ?? "", dueDate: toDate(p.dueDate) },
    });
  } else if (action.type === "update_task") {
    const { taskId, dueDate, ...rest } = UpdateTaskInput.parse(raw);
    await db.task.update({ where: { id: taskId }, data: { ...rest, dueDate: toDate(dueDate) } });
  } else {
    throw new Error(`未知動作類型：${action.type}`);
  }
  return db.pendingAction.update({ where: { id }, data: { status: "approved" } });
}
