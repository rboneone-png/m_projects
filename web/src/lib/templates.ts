import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { createTask, TaskInputError } from "@/lib/tasks";

export const MAX_TEMPLATES = 30;
export const MAX_TEMPLATE_ITEMS = 30;
export const TemplateInput = z.object({ taskId: z.string().min(1, "taskId 必填"), name: z.string().trim().min(1, "範本名稱不能是空的").max(40, "範本名稱最多 40 字") }).strict();

const parseItems = (s: string): string[] => {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export async function listTemplates(projectId: string) {
  const rows = await db.taskTemplate.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } });
  return rows.map((t) => ({ id: t.id, name: t.name, title: t.title, priority: t.priority, items: parseItems(t.checklist).length }));
}

/** 把一個任務另存為範本：記標題、描述、優先級與檢查清單（不含負責人、日期、留言）；同名會覆蓋 */
export async function saveTemplate(projectId: string, input: unknown) {
  const { taskId, name } = TemplateInput.parse(input);
  const task = await db.task.findFirst({ where: { id: taskId, projectId }, include: { checklist: { orderBy: [{ position: "asc" }, { id: "asc" }], select: { text: true } } } });
  if (!task) throw new TaskInputError("找不到這個任務");
  const exists = await db.taskTemplate.findUnique({ where: { projectId_name: { projectId, name } }, select: { id: true } });
  if (!exists && (await db.taskTemplate.count({ where: { projectId } })) >= MAX_TEMPLATES) throw new TaskInputError(`每個專案最多 ${MAX_TEMPLATES} 個範本`);
  const data = { title: task.title, description: task.description, priority: task.priority, checklist: JSON.stringify(task.checklist.map((c) => c.text).slice(0, MAX_TEMPLATE_ITEMS)) };
  const row = await db.taskTemplate.upsert({ where: { projectId_name: { projectId, name } }, create: { projectId, name, ...data }, update: data });
  return { id: row.id, name: row.name };
}

/** 用範本建立新任務（待辦、不指派）；呼叫前需已確認編輯權限 */
export async function useTemplate(projectId: string, templateId: string, actor: { userId: string; name: string }) {
  const t = await db.taskTemplate.findFirst({ where: { id: templateId, projectId } });
  if (!t) return null;
  const task = await createTask(projectId, { title: t.title, description: t.description, priority: t.priority }, actor);
  const items = parseItems(t.checklist);
  if (items.length) await db.checklistItem.createMany({ data: items.map((text, i) => ({ taskId: task.id, text, position: i })) });
  return task;
}
