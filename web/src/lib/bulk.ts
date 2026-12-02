import "server-only";
import { z } from "zod/v4";
import { db, STATUSES } from "@/lib/db";
import { assertMember } from "@/lib/permissions";
import { PRIORITIES, TaskInputError, updateTask } from "@/lib/tasks";
import { attachmentKeys } from "@/lib/attachments";
import { deleteFiles } from "@/lib/storage";

export const MAX_BULK = 100;

const Ids = z.array(z.string().min(1)).min(1, "請先選取任務").max(MAX_BULK, `一次最多 ${MAX_BULK} 個任務`);

/** 批次動作：一次改狀態／優先級／負責人／截止日（只放要改的欄位），或一次刪除 */
export const BulkInput = z.union([
  z
    .object({
      taskIds: Ids,
      patch: z
        .object({
          status: z.enum(STATUSES),
          priority: z.enum(PRIORITIES),
          assigneeId: z.string().min(1).nullable(),
          dueDate: z.string().nullable(),
        })
        .partial()
        .strict()
        .refine((p) => Object.keys(p).length > 0, "沒有要修改的欄位"),
    })
    .strict(),
  z.object({ taskIds: Ids, delete: z.literal(true) }).strict(),
]);
export type BulkInput = z.infer<typeof BulkInput>;

type Actor = { userId: string; name: string };

/** 確認所有任務都屬於這個專案（不屬於的一律當作不存在，整批都不動） */
async function assertTasksInProject(projectId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  const found = await db.task.count({ where: { id: { in: unique }, projectId } });
  if (found !== unique.length) throw new TaskInputError("有任務不存在或不屬於這個專案");
  return unique;
}

/** 每個任務各自走一般的修改流程（活動紀錄、通知、重複任務、解除阻擋都照常）。呼叫前需已確認編輯權限。 */
export async function bulkUpdate(projectId: string, input: BulkInput, actor: Actor) {
  const ids = await assertTasksInProject(projectId, input.taskIds);
  if ("delete" in input) {
    const keys = await attachmentKeys({ taskId: { in: ids } });
    const { count } = await db.task.deleteMany({ where: { id: { in: ids }, projectId } });
    await deleteFiles(keys);
    return { count };
  }
  if (input.patch.assigneeId) await assertMember(projectId, input.patch.assigneeId); // 先檢查一次，避免做到一半才失敗
  for (const id of ids) await updateTask(id, input.patch, actor);
  return { count: ids.length };
}
