import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localWeekdayHour, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import { generateReport } from "@/lib/reports";
import { notify } from "@/lib/notifications";

/**
 * 每週自動週報：開啟 weeklyReport 的專案，在設定的星期與時間之後自動產生週報，並通知所有成員。
 * - REPORT_WEEKDAY：0（週日）～6（週六），預設 1（週一）；daily 每天產生；off 整個關閉
 * - REPORT_HOUR：0～23，預設 9（依 REMINDER_TZ 時區）
 * 由排程（/api/cron/due-reminders 或內建排程）呼叫；每次最多處理 BATCH 個專案，其餘下次再跑。
 * 同一專案同一天只產生一次（JobRun 唯一 key 佔位）；AI 失敗會釋放佔位，下次排程再試。
 */
const BATCH = 5;
const SYSTEM = { id: "system", name: "系統" };

export function weeklyReportSchedule() {
  const wd = process.env.REPORT_WEEKDAY || "1";
  const hour = Number(process.env.REPORT_HOUR || 9);
  return {
    weekday: wd === "daily" || wd === "off" ? (wd as "daily" | "off") : Math.min(6, Math.max(0, Number(wd) || 0)),
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 9,
  };
}

/** 現在是否該產生週報（到了設定的星期，且已過設定的時間） */
export function isReportTime(now = new Date()) {
  const s = weeklyReportSchedule();
  if (s.weekday === "off") return false;
  const local = localWeekdayHour(reminderTimeZone(), now);
  return (s.weekday === "daily" || local.weekday === s.weekday) && local.hour >= s.hour;
}

async function claim(key: string) {
  try {
    await db.jobRun.create({ data: { key } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

export async function runWeeklyReports(now = new Date()) {
  if (!isReportTime(now)) return { due: false, generated: 0, failed: 0 };
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return { due: true, generated: 0, failed: 0 };

  const today = todayIn(reminderTimeZone(), now);
  const prefix = `weekly-report:`;
  const done = new Set(
    (await db.jobRun.findMany({ where: { key: { startsWith: prefix, endsWith: `:${today}` } }, select: { key: true } })).map((j) => j.key),
  );
  const projects = (await db.project.findMany({ where: { weeklyReport: true, archivedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }))
    .filter((p) => !done.has(`${prefix}${p.id}:${today}`))
    .slice(0, BATCH);

  let generated = 0;
  let failed = 0;
  for (const p of projects) {
    const key = `${prefix}${p.id}:${today}`;
    if (!(await claim(key))) continue; // 別的伺服器正在處理
    try {
      const report = await generateReport(p.id, null, { auto: true });
      const members = await db.projectMember.findMany({ where: { projectId: p.id }, select: { userId: true } });
      await notify(
        members.map((m) => m.userId),
        { type: "report", actor: SYSTEM, projectId: p.id, message: `專案「${p.name}」的本週週報已產生`, link: `/projects/${p.id}/reports#${report.id}` },
      );
      generated++;
    } catch (e) {
      console.error("[weekly-report] 產生失敗", p.id, e);
      await db.jobRun.delete({ where: { key } }).catch(() => {}); // 釋放佔位，下次再試
      failed++;
    }
  }
  return { due: true, generated, failed };
}
