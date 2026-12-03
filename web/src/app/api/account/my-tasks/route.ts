import { withUser } from "@/lib/api";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/export";
import { toDateOnly } from "@/lib/dates";

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIORITY: Record<string, string> = { low: "低", medium: "中", high: "高" };

// 匯出「我負責、未完成」的任務（只含目前仍是成員的專案；封存的專案不含），CSV 可用 Excel 開
export const GET = withUser(async (user) => {
  const tasks = await db.task.findMany({
    where: { assigneeId: user.id, status: { not: "done" }, project: { archivedAt: null, members: { some: { userId: user.id } } } },
    include: { project: { select: { name: true } } },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    take: 2000,
  });
  const rows: (string | number | null)[][] = [["專案", "標題", "狀態", "優先級", "截止日", "預估工時"]];
  for (const t of tasks) rows.push([t.project.name, t.title, STATUS[t.status] ?? t.status, PRIORITY[t.priority] ?? t.priority, t.dueDate ? toDateOnly(t.dueDate) : "", t.estimateHours]);
  return new Response(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="my-tasks.csv"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
});
