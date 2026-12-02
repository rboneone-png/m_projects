import "server-only";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { lastSchedulerRun } from "@/lib/heartbeat";
import { aiDay, getAiDefaults } from "@/lib/aiQuota";
import { MODEL } from "@/lib/agent/agent";
import { reminderTimeZone } from "@/lib/reminders";
import { weeklyReportSchedule } from "@/lib/weeklyReports";
import { isRegistrationOpen } from "@/lib/registration";

async function fileSize(p: string) {
  try {
    return (await stat(p)).size;
  } catch {
    return null;
  }
}

/** 資料夾總大小（最多走訪 20000 個檔案，避免在超大目錄卡住） */
async function dirSize(dir: string): Promise<{ bytes: number; truncated: boolean }> {
  let bytes = 0;
  let seen = 0;
  const walk = async (d: string): Promise<boolean> => {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      if (seen++ > 20_000) return true;
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (await walk(p)) return true;
      } else if (e.isFile()) bytes += (await fileSize(p)) ?? 0;
    }
    return false;
  };
  const truncated = await walk(dir);
  return { bytes, truncated };
}

/** 只回傳「有沒有設定」與非機密的資訊（網域、時區），絕不回傳金鑰、密碼或完整網址 */
export async function loadSystemStatus() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  const dbFile = dbUrl.startsWith("file:") ? path.resolve("prisma", dbUrl.slice(5)) : null;
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || "uploads");
  const day = aiDay();
  const [users, projects, tasks, att, ai, aiToday, lastRun, lastWeekly, lastRisk, lastReminder, channels, defaults, regOpen, dbBytes, uploads] = await Promise.all([
    db.user.count(),
    db.project.count(),
    db.task.count(),
    db.attachment.aggregate({ _count: { _all: true }, _sum: { size: true } }),
    Promise.resolve(!!process.env.ANTHROPIC_API_KEY),
    db.aiUsage.aggregate({ where: { day }, _sum: { count: true }, _count: { _all: true } }),
    lastSchedulerRun(),
    db.projectReport.findFirst({ where: { auto: true, kind: "weekly" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.projectReport.findFirst({ where: { auto: true, kind: "risk" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.dueReminder.findFirst({ orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
    db.notifyChannel.groupBy({ by: ["enabled"], _count: { _all: true } }),
    getAiDefaults(),
    isRegistrationOpen(),
    dbFile ? fileSize(dbFile) : Promise.resolve(null),
    dirSize(uploadDir),
  ]);

  let smtpHost: string | null = null;
  try {
    smtpHost = process.env.SMTP_URL ? new URL(process.env.SMTP_URL).hostname : null;
  } catch {
    smtpHost = "（SMTP_URL 格式不正確）";
  }
  let appHost: string | null = null;
  try {
    appHost = process.env.APP_URL ? new URL(process.env.APP_URL).host : null;
  } catch {
    appHost = "（APP_URL 格式不正確）";
  }
  const sched = weeklyReportSchedule();
  const minutes = Number(process.env.REMINDER_INTERVAL_MINUTES);
  return {
    counts: { users, projects, tasks, attachments: att._count._all },
    storage: { dbBytes, attachmentBytes: att._sum.size ?? 0, uploadsDirBytes: uploads.bytes, uploadsTruncated: uploads.truncated },
    scheduler: {
      builtin: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
      cron: !!process.env.CRON_SECRET,
      last: lastRun,
      lastDueReminder: lastReminder?.sentAt.toISOString() ?? null,
      lastWeeklyReport: lastWeekly?.createdAt.toISOString() ?? null,
      lastRisk: lastRisk?.createdAt.toISOString() ?? null,
      weekly: sched.weekday === "off" ? "關閉" : sched.weekday === "daily" ? `每天 ${sched.hour}:00 後` : `每週${"日一二三四五六"[sched.weekday]} ${sched.hour}:00 後`,
      riskHour: process.env.RISK_HOUR ?? "預設",
    },
    mail: { smtpHost, from: !!process.env.MAIL_FROM },
    appHost,
    ai: { keyConfigured: ai, model: MODEL, todayRequests: aiToday._sum.count ?? 0, todayUsers: aiToday._count._all, defaultAccess: defaults.access, defaultLimit: defaults.dailyLimit },
    channels: { enabled: channels.find((c) => c.enabled)?._count._all ?? 0, disabled: channels.find((c) => !c.enabled)?._count._all ?? 0 },
    registrationOpen: regOpen,
    timezone: reminderTimeZone(),
    node: process.version,
    uptimeSeconds: Math.round(process.uptime()),
    now: new Date().toISOString(),
  };
}
export type SystemStatus = Awaited<ReturnType<typeof loadSystemStatus>>;
