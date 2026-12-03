import "server-only";
import { db } from "@/lib/db";
import { addDays, localWeekdayHour, toDateOnly, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";

const WEEKS = 8;
const DAY = 86_400_000;

export type DashboardData = {
  total: number;
  open: number;
  done: number;
  overdue: number;
  completedThisWeek: number; // 最近 7 天標為完成、且目前仍是完成（和週報同一個定義）
  status: { todo: number; in_progress: number; done: number };
  /** 最近 8 週（週一開始）每週完成的任務數，舊 → 新 */
  weekly: { week: string; completed: number }[];
  /** 每位成員未完成的任務（分成逾期與未逾期）；最後一列可能是「未指派」 */
  workload: { name: string; onTrack: number; overdue: number; hours: number }[];
  /** 未完成任務的預估工時總和（小時）；沒有人填預估就是 0 */
  openHours: number;
  /** 所有任務已記錄的實際工時總和（小時）與有預估又有實際的任務之預估總和，用來看估得準不準 */
  actualHours: number;
  estimateOfActual: number;
  /** 各標籤的未完成任務數（多到少，最多 10 個）；沒有標籤的任務不算 */
  labels: { name: string; color: string; count: number }[];
};

/** 儀表板數字：全部由資料庫計算。時間依 REMINDER_TZ。 */
export async function getDashboard(projectId: string, now = new Date()): Promise<DashboardData> {
  const tz = reminderTimeZone();
  const today = todayIn(tz, now);
  const monday = addDays(today, -((localWeekdayHour(tz, now).weekday + 6) % 7));
  const weekStarts = Array.from({ length: WEEKS }, (_, i) => addDays(monday, -7 * (WEEKS - 1 - i)));
  const since = new Date(now.getTime() - (WEEKS * 7 + 1) * DAY); // 多抓一天，時區邊界再用日期字串過濾

  const [tasks, members, doneEvents] = await Promise.all([
    db.task.findMany({ where: { projectId }, select: { status: true, dueDate: true, assigneeId: true, estimateHours: true, actualHours: true, labels: { select: { label: { select: { name: true, color: true } } } } } }),
    db.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
    db.taskActivity.findMany({
      where: { task: { projectId }, field: "status", toValue: "done", createdAt: { gte: since } },
      select: { taskId: true, createdAt: true, task: { select: { status: true } } },
    }),
  ]);

  const isOverdue = (t: (typeof tasks)[number]) => t.status !== "done" && !!t.dueDate && toDateOnly(t.dueDate) < today;
  const status = { todo: 0, in_progress: 0, done: 0 };
  for (const t of tasks) if (t.status in status) status[t.status as keyof typeof status]++;

  // 每週完成數：同一任務同一週被標完成多次只算一次
  const seen = new Set<string>();
  const weekly = weekStarts.map((w) => ({ week: w, completed: 0 }));
  for (const e of doneEvents) {
    const day = todayIn(tz, e.createdAt);
    const i = weekStarts.findLastIndex((w) => day >= w);
    if (i < 0) continue;
    const key = `${e.taskId}:${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    weekly[i].completed++;
  }

  const openOf = (pred: (t: (typeof tasks)[number]) => boolean) => {
    const mine = tasks.filter((t) => t.status !== "done" && pred(t));
    const overdue = mine.filter(isOverdue).length;
    const hours = Math.round(mine.reduce((n, t) => n + (t.estimateHours ?? 0), 0) * 100) / 100;
    return { onTrack: mine.length - overdue, overdue, hours };
  };
  const workload = members
    .map((m) => ({ name: m.user.name, ...openOf((t) => t.assigneeId === m.userId) }))
    .filter((w) => w.onTrack + w.overdue > 0)
    .sort((a, b) => b.overdue + b.onTrack - (a.overdue + a.onTrack) || a.name.localeCompare(b.name));
  const unassigned = openOf((t) => !t.assigneeId);
  if (unassigned.onTrack + unassigned.overdue > 0) workload.push({ name: "未指派", ...unassigned });

  const labelCount = new Map<string, { name: string; color: string; count: number }>();
  for (const t of tasks) {
    if (t.status === "done") continue;
    for (const { label } of t.labels) {
      const e = labelCount.get(label.name) ?? { name: label.name, color: label.color, count: 0 };
      e.count++;
      labelCount.set(label.name, e);
    }
  }
  const labels = [...labelCount.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10);

  const sevenDaysAgo = now.getTime() - 7 * DAY;
  return {
    total: tasks.length,
    open: status.todo + status.in_progress,
    done: status.done,
    overdue: tasks.filter(isOverdue).length,
    completedThisWeek: new Set(doneEvents.filter((e) => e.createdAt.getTime() >= sevenDaysAgo && e.task.status === "done").map((e) => e.taskId)).size,
    status,
    weekly,
    workload,
    labels,
    actualHours: Math.round(tasks.reduce((n, t) => n + (t.actualHours ?? 0), 0) * 100) / 100,
    estimateOfActual: Math.round(tasks.filter((t) => t.actualHours !== null).reduce((n, t) => n + (t.estimateHours ?? 0), 0) * 100) / 100,
    openHours: Math.round(tasks.filter((t) => t.status !== "done").reduce((n, t) => n + (t.estimateHours ?? 0), 0) * 100) / 100,
  };
}
