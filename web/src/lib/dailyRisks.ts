import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localWeekdayHour, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import { assessRisk, collectReportData, writeReport } from "@/lib/reports";
import { parseRiskHour } from "@/lib/riskHour";
import { notify } from "@/lib/notifications";

/**
 * 每日風險提醒（排程 Agent）：開啟 dailyRisk 的專案，每天在 RISK_HOUR 點（依 REMINDER_TZ，預設 9）之後檢查一次。
 * - 先用程式判斷有沒有風險（逾期、今明天到期但還沒開始、沒人負責的高優先任務）；沒有風險就什麼都不做、不呼叫 AI
 * - 有風險才請 AI 寫一份簡短的提醒，存成一份報告（kind = risk），並通知專案的擁有者與編輯者
 * - 同一專案同一天只檢查一次（JobRun 唯一 key 佔位）；AI 失敗會釋放佔位，下次排程再試
 * RISK_HOUR=off 可整個關閉。和截止日提醒、每週自動週報共用排程（/api/cron/due-reminders 或 REMINDER_INTERVAL_MINUTES）。
 */
const BATCH = 5;
const SYSTEM = { id: "system", name: "系統" };

export function isRiskTime(now = new Date()) {
  const hour = parseRiskHour(process.env.RISK_HOUR);
  return hour !== null && localWeekdayHour(reminderTimeZone(), now).hour >= hour;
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

export async function runDailyRisks(now = new Date()) {
  if (!isRiskTime(now)) return { due: false, checked: 0, alerted: 0, failed: 0 };
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return { due: true, checked: 0, alerted: 0, failed: 0 };

  const today = todayIn(reminderTimeZone(), now);
  const prefix = "daily-risk:";
  const done = new Set(
    (await db.jobRun.findMany({ where: { key: { startsWith: prefix, endsWith: `:${today}` } }, select: { key: true } })).map((j) => j.key),
  );
  const projects = (await db.project.findMany({ where: { dailyRisk: true, archivedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }))
    .filter((p) => !done.has(`${prefix}${p.id}:${today}`))
    .slice(0, BATCH);

  let checked = 0;
  let alerted = 0;
  let failed = 0;
  for (const p of projects) {
    const key = `${prefix}${p.id}:${today}`;
    if (!(await claim(key))) continue; // 別的伺服器正在處理
    try {
      const { data, stats, since } = await collectReportData(p.id, now);
      checked++;
      const risk = assessRisk(data);
      if (!risk.risky) continue; // 沒有風險：今天不再檢查，也不呼叫 AI

      const content = await writeReport(data, "risk");
      const report = await db.projectReport.create({
        data: { projectId: p.id, periodStart: since, periodEnd: now, stats: JSON.stringify(stats), content, auto: true, kind: "risk" },
      });
      const parts = [
        risk.overdue && `逾期 ${risk.overdue} 項`,
        risk.dueSoonNotStarted && `今明天到期還沒開始 ${risk.dueSoonNotStarted} 項`,
        risk.unassignedHigh && `沒人負責的高優先 ${risk.unassignedHigh} 項`,
      ].filter(Boolean);
      const members = await db.projectMember.findMany({ where: { projectId: p.id, role: { in: ["owner", "editor"] } }, select: { userId: true } });
      await notify(
        members.map((m) => m.userId),
        {
          type: "risk",
          actor: SYSTEM,
          projectId: p.id,
          message: `專案「${p.name}」今天有風險要處理：${parts.join("、")}`,
          link: `/projects/${p.id}/reports#${report.id}`,
        },
      );
      alerted++;
    } catch (e) {
      console.error("[daily-risk] 失敗", p.id, e);
      await db.jobRun.delete({ where: { key } }).catch(() => {}); // 釋放佔位，下次再試
      failed++;
    }
  }
  return { due: true, checked, alerted, failed };
}
