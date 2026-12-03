import "server-only";
import { db } from "@/lib/db";
import { parseDateOnly, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";

/** 我負責、未完成、已逾期的任務數（只算使用中的專案）；導覽列「我的任務」旁的紅色徽章用 */
export async function countMyOverdue(userId: string): Promise<number> {
  const today = parseDateOnly(todayIn(reminderTimeZone()))!;
  return db.task.count({
    where: { assigneeId: userId, status: { not: "done" }, dueDate: { lt: today }, project: { archivedAt: null, members: { some: { userId } } } },
  });
}
