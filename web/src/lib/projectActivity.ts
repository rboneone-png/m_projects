import "server-only";
import { db } from "@/lib/db";
import { describeActivity } from "@/lib/activityText";
import { mentionsToPlain } from "@/lib/mentions";

export const PAGE_SIZE = 50;

export type FeedItem = { projectId: string; projectName: string; key: string; kind: "activity" | "comment"; at: string; actor: string; viaAi: boolean; taskId: string; taskTitle: string; text: string };

/**
 * 專案動態：任務的活動紀錄與留言，依時間由新到舊。before（ISO 時間）之前的 PAGE_SIZE 筆，
 * next 有值代表還有更舊的，把它當成下一頁的 before。
 */
export async function projectFeed(projectId: string | string[], before?: Date) {
  const where = (extra: object) => ({ task: { projectId: Array.isArray(projectId) ? { in: projectId } : projectId }, ...(before ? { createdAt: { lt: before } } : {}), ...extra });
  const [acts, comments] = await Promise.all([
    db.taskActivity.findMany({ where: where({}), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE_SIZE + 1, include: { actor: { select: { name: true } }, task: { select: { id: true, title: true, projectId: true, project: { select: { name: true } } } } } }),
    db.comment.findMany({ where: where({}), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE_SIZE + 1, include: { author: { select: { name: true } }, task: { select: { id: true, title: true, projectId: true, project: { select: { name: true } } } } } }),
  ]);
  const items: (FeedItem & { t: number })[] = [
    ...acts.map((a) => ({
      key: `a${a.id}`,
      kind: "activity" as const,
      at: a.createdAt.toISOString(),
      t: a.createdAt.getTime(),
      actor: a.actor?.name ?? "（已刪除的使用者）",
      viaAi: a.viaAi,
      projectId: a.task.projectId,
      projectName: a.task.project.name,
      taskId: a.task.id,
      taskTitle: a.task.title,
      text: describeActivity({ field: a.field, from: a.fromValue, to: a.toValue }),
    })),
    ...comments.map((c) => {
      const plain = mentionsToPlain(c.body).replace(/\s+/g, " ").trim();
      return {
        key: `c${c.id}`,
        kind: "comment" as const,
        at: c.createdAt.toISOString(),
        t: c.createdAt.getTime(),
        actor: c.author?.name ?? "（已刪除的使用者）",
        viaAi: false,
        projectId: c.task.projectId,
        projectName: c.task.project.name,
        taskId: c.task.id,
        taskTitle: c.task.title,
        text: `留言：${plain.length > 120 ? plain.slice(0, 120) + "…" : plain}`,
      };
    }),
  ].sort((a, b) => b.t - a.t || (a.key < b.key ? 1 : -1));
  const page = items.slice(0, PAGE_SIZE);
  const next = items.length > PAGE_SIZE ? page[page.length - 1].at : null;
  return { items: page.map((i) => ({ key: i.key, kind: i.kind, at: i.at, actor: i.actor, viaAi: i.viaAi, projectId: i.projectId, projectName: i.projectName, taskId: i.taskId, taskTitle: i.taskTitle, text: i.text })) as FeedItem[], next };
}
