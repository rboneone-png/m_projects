import { db } from "@/lib/db";
import { toDateOnly } from "@/lib/dates";
import { appUrl } from "@/lib/mail";
import { buildIcs } from "@/lib/ics";

type Ctx = { params: Promise<{ token: string }> };

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIO: Record<string, string> = { low: "低", medium: "中", high: "高" };

// 行事曆訂閱（iCal）：網址裡的私密代碼就是身分，不需要登入。內容是「指派給我、還沒完成、有截止日」的任務。
export async function GET(_req: Request, { params }: Ctx) {
  const token = (await params).token.replace(/\.ics$/, "");
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return notFound();
  const feed = await db.calendarFeed.findUnique({ where: { token }, select: { userId: true } });
  if (!feed) return notFound();
  const user = { id: feed.userId };

  const tasks = await db.task.findMany({
    where: { assigneeId: user.id, status: { not: "done" }, dueDate: { not: null }, project: { members: { some: { userId: user.id } } } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    take: 500,
    select: { id: true, title: true, status: true, priority: true, dueDate: true, projectId: true, project: { select: { name: true } } },
  });
  const link = (projectId: string, taskId: string) => {
    try {
      return appUrl(`/projects/${projectId}/tasks/${taskId}`);
    } catch {
      return undefined; // 沒設定 APP_URL
    }
  };
  const body = buildIcs(
    "M Projects 我的任務",
    tasks.map((t) => ({
      uid: `${t.id}@m-projects`,
      date: toDateOnly(t.dueDate!),
      summary: `${t.title}（${t.project.name}）`,
      description: `專案：${t.project.name}\n狀態：${STATUS[t.status] ?? t.status}\n優先級：${PRIO[t.priority] ?? t.priority}`,
      url: link(t.projectId, t.id),
    })),
  );
  return new Response(body, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="m-projects.ics"', "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" },
  });
}
