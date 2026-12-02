import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { filterToParams, isFilterActive, parseFilter } from "@/lib/taskFilter";
import { TaskInputError } from "@/lib/tasks";

export const MAX_VIEWS = 20;
export const ViewInput = z.object({ name: z.string().trim().min(1, "檢視名稱不能是空的").max(30, "檢視名稱最多 30 字"), query: z.string().max(500, "篩選條件太長") });

/** 只留下看得懂的篩選條件；空的條件不能存 */
export function cleanQuery(query: string) {
  const f = parseFilter(new URLSearchParams(query));
  if (!isFilterActive(f)) throw new TaskInputError("目前沒有任何篩選條件，先設定篩選再儲存");
  return filterToParams(f).toString();
}

export const listViews = (userId: string, projectId: string) =>
  db.savedView.findMany({ where: { userId, projectId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, query: true } });

export async function saveView(userId: string, projectId: string, input: unknown) {
  const { name, query } = ViewInput.parse(input);
  const clean = cleanQuery(query);
  const exists = await db.savedView.findUnique({ where: { userId_projectId_name: { userId, projectId, name } }, select: { id: true } });
  if (!exists && (await db.savedView.count({ where: { userId, projectId } })) >= MAX_VIEWS) throw new TaskInputError(`每個專案最多存 ${MAX_VIEWS} 個檢視`);
  return db.savedView.upsert({
    where: { userId_projectId_name: { userId, projectId, name } },
    create: { userId, projectId, name, query: clean },
    update: { query: clean },
    select: { id: true, name: true, query: true },
  });
}
