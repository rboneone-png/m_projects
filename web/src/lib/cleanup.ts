import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { attachmentKeys } from "@/lib/attachments";
import { deleteFiles } from "@/lib/storage";

const DAY = 86_400_000;
export const CleanupInput = z.object({ days: z.number().int("天數要是整數").min(7, "至少 7 天").max(3650, "最多 3650 天"), dryRun: z.boolean().optional() }).strict();

/** 清除「已完成超過 N 天」的任務（連同留言、附件、紀錄）。dryRun 只回報會刪幾個。呼叫前需已確認是擁有者。 */
export async function cleanupDone(projectId: string, input: unknown, now = new Date()) {
  const { days, dryRun } = CleanupInput.parse(input);
  const where = { projectId, status: "done", updatedAt: { lt: new Date(now.getTime() - days * DAY) } };
  if (dryRun) return { count: await db.task.count({ where }), deleted: false };
  const ids = (await db.task.findMany({ where, select: { id: true } })).map((t) => t.id);
  if (!ids.length) return { count: 0, deleted: true };
  const keys = await attachmentKeys({ taskId: { in: ids } });
  const { count } = await db.task.deleteMany({ where: { id: { in: ids } } });
  await deleteFiles(keys); // 資料刪除成功後再清附件檔案
  return { count, deleted: true };
}
