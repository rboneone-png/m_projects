import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";
import { TaskInputError } from "@/lib/tasks";

/**
 * 任務檢查清單。呼叫前需已確認編輯權限（requireTaskRole editor）。
 * 新增、勾選、取消勾選、刪除會記在任務活動紀錄（field = "checklist"）；改字與排序不記。
 */
export const CHECKLIST_LIMITS = { text: 200, items: 100, perRequest: 20 };

export const ItemText = z.string().trim().min(1, "項目不能是空的").max(CHECKLIST_LIMITS.text, `項目最多 ${CHECKLIST_LIMITS.text} 字`);
export const ItemTexts = z.array(ItemText).min(1).max(CHECKLIST_LIMITS.perRequest, `一次最多新增 ${CHECKLIST_LIMITS.perRequest} 項`);

type Actor = { userId: string; viaAi?: boolean };
const q = (s: string) => `「${s.length > 40 ? s.slice(0, 40) + "…" : s}」`;

const log = (taskId: string, actor: Actor, text: string) =>
  db.taskActivity.create({ data: { taskId, actorId: actor.userId, field: "checklist", toValue: text, viaAi: !!actor.viaAi } });

export async function addItems(taskId: string, texts: string[], actor: Actor) {
  const items = ItemTexts.parse(texts);
  return db.$transaction(async (tx) => {
    const count = await tx.checklistItem.count({ where: { taskId } });
    if (count + items.length > CHECKLIST_LIMITS.items) throw new TaskInputError(`每個任務最多 ${CHECKLIST_LIMITS.items} 個項目`);
    const last = await tx.checklistItem.findFirst({ where: { taskId }, orderBy: { position: "desc" }, select: { position: true } });
    const start = (last?.position ?? -1) + 1;
    await tx.checklistItem.createMany({ data: items.map((text, i) => ({ taskId, text, position: start + i })) });
    await tx.taskActivity.create({
      data: {
        taskId,
        actorId: actor.userId,
        field: "checklist",
        toValue: items.length === 1 ? `新增項目${q(items[0])}` : `新增 ${items.length} 個項目`,
        viaAi: !!actor.viaAi,
      },
    });
    return tx.checklistItem.findMany({ where: { taskId }, orderBy: [{ position: "asc" }, { id: "asc" }] });
  });
}

/** 讀取項目並回傳所屬任務 ID；找不到 404（權限由呼叫端用任務 ID 檢查） */
export async function findItem(id: string) {
  const item = await db.checklistItem.findUnique({ where: { id } });
  if (!item) throw new PermissionError("找不到項目", 404);
  return item;
}

export const ItemPatch = z.object({ text: ItemText, done: z.boolean() }).partial().strict();

export async function updateItem(id: string, patch: z.infer<typeof ItemPatch>, actor: Actor) {
  const item = await findItem(id);
  const updated = await db.checklistItem.update({ where: { id }, data: patch });
  if (patch.done !== undefined && patch.done !== item.done)
    await log(item.taskId, actor, `${patch.done ? "完成" : "取消完成"}項目${q(updated.text)}`);
  return updated;
}

export async function deleteItem(id: string, actor: Actor) {
  const item = await findItem(id);
  await db.checklistItem.delete({ where: { id } });
  await log(item.taskId, actor, `刪除項目${q(item.text)}`);
}

/** 依給定順序重新排序；ids 必須剛好是這個任務的全部項目 */
export async function reorderItems(taskId: string, ids: string[]) {
  const existing = await db.checklistItem.findMany({ where: { taskId }, select: { id: true } });
  const set = new Set(existing.map((x) => x.id));
  if (ids.length !== set.size || new Set(ids).size !== ids.length || !ids.every((id) => set.has(id)))
    throw new TaskInputError("項目清單已變更，請重新整理");
  await db.$transaction(ids.map((id, position) => db.checklistItem.update({ where: { id }, data: { position } })));
}
