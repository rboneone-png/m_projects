import "server-only";
import { db } from "@/lib/db";
import { mentionsToPlain } from "@/lib/mentions";
import { snippet } from "@/lib/snippet";

export const SEARCH_LIMIT = 50;
export const MAX_QUERY = 100;

type Where = "標題" | "描述" | "留言" | "檢查清單";

export type SearchHit = {
  taskId: string;
  projectId: string;
  projectName: string;
  title: string;
  status: string;
  where: Where;
  text: string; // 命中的那段文字（前後截斷）
};

/**
 * 在「我是成員的所有專案」裡搜尋任務的標題、描述、留言、檢查清單。
 * 只會搜到自己有權限的專案；每個任務只列一次（標題 > 描述 > 留言 > 檢查清單 的順序取第一個命中）。
 */
export async function searchTasks(userId: string, raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, MAX_QUERY);
  if (!q) return [];
  const needle = q.toLowerCase();
  const has = (s: string) => s.toLowerCase().includes(needle);
  // 資料庫先粗篩（LIKE 的萬用字元 % _ 也會被當成條件，所以取回後再用 JS 精確比對）
  const tasks = await db.task.findMany({
    where: {
      project: { members: { some: { userId } } },
      OR: [{ title: { contains: q } }, { description: { contains: q } }, { comments: { some: { body: { contains: q } } } }, { checklist: { some: { text: { contains: q } } } }],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: 300,
    select: {
      id: true,
      title: true,
      status: true,
      description: true,
      project: { select: { id: true, name: true } },
      comments: { orderBy: { createdAt: "desc" }, select: { body: true } },
      checklist: { orderBy: { position: "asc" }, select: { text: true } },
    },
  });

  const hits: SearchHit[] = [];
  for (const t of tasks) {
    const candidates: [Where, string | undefined][] = [
      ["標題", has(t.title) ? t.title : undefined],
      ["描述", has(t.description) ? t.description : undefined],
      ["留言", t.comments.map((c) => mentionsToPlain(c.body)).find(has)],
      ["檢查清單", t.checklist.map((c) => c.text).find(has)],
    ];
    const found = candidates.find(([, text]) => text !== undefined);
    if (!found) continue;
    hits.push({ taskId: t.id, projectId: t.project.id, projectName: t.project.name, title: t.title, status: t.status, where: found[0], text: snippet(found[1]!, q) });
    if (hits.length >= SEARCH_LIMIT) break;
  }
  return hits;
}
