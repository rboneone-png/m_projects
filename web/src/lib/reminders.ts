import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { addDays, parseDateOnly, toDateOnly, todayIn } from "@/lib/dates";
import { notify, taskLink } from "@/lib/notifications";

/**
 * 截止日提醒：通知負責人
 * - due_soon：明天或今天到期（未完成）
 * - overdue：已逾期（未完成，只看最近 OVERDUE_LOOKBACK_DAYS 天內到期的，避免第一次啟用時一次湧入大量舊任務）
 *
 * 可以重複執行：每個「任務 × 提醒種類 × 截止日 × 負責人」只提醒一次（DueReminder 唯一索引）。
 * 改了截止日或換了負責人，會依新的設定再提醒一次。
 */
const SYSTEM = { id: "system", name: "系統" };
const OVERDUE_LOOKBACK_DAYS = 7;
const BATCH = 500;

export const reminderTimeZone = () => process.env.REMINDER_TZ || "Asia/Taipei";

type Kind = "due_soon" | "overdue";

export async function runDueReminders(now = new Date()) {
  const today = todayIn(reminderTimeZone(), now);
  const tomorrow = addDays(today, 1);
  const d = (s: string) => parseDateOnly(s)!;
  const open = { status: { not: "done" }, assigneeId: { not: null }, project: { archivedAt: null } }; // 封存的專案不提醒

  const [soon, overdue] = await Promise.all([
    db.task.findMany({
      where: { ...open, dueDate: { gte: d(today), lte: d(tomorrow) } },
      select: { id: true, title: true, projectId: true, assigneeId: true, dueDate: true },
      orderBy: { dueDate: "asc" },
      take: BATCH,
    }),
    db.task.findMany({
      where: { ...open, dueDate: { gte: d(addDays(today, -OVERDUE_LOOKBACK_DAYS)), lt: d(today) } },
      select: { id: true, title: true, projectId: true, assigneeId: true, dueDate: true },
      orderBy: { dueDate: "asc" },
      take: BATCH,
    }),
  ]);

  let sent = 0;
  const send = async (kind: Kind, t: (typeof soon)[number]) => {
    const due = toDateOnly(t.dueDate!);
    // 先佔位再通知：同時跑兩次時，只有搶到唯一索引的那次會發通知
    try {
      await db.dueReminder.create({ data: { taskId: t.id, kind, dueDate: t.dueDate!, userId: t.assigneeId! } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
      throw e;
    }
    const when = kind === "overdue" ? `已逾期（截止日 ${due}）` : due === today ? `今天（${due}）到期` : `明天（${due}）到期`;
    await notify([t.assigneeId], {
      type: kind,
      actor: SYSTEM,
      projectId: t.projectId,
      taskId: t.id,
      message: `你負責的任務「${t.title}」${when}`,
      link: taskLink(t.projectId, t.id),
    });
    sent++;
  };

  for (const t of soon) await send("due_soon", t);
  for (const t of overdue) await send("overdue", t);
  return { today, checked: soon.length + overdue.length, sent };
}
