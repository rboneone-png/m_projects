import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runDueReminders } from "@/lib/reminders";
import { runWeeklyReports } from "@/lib/weeklyReports";
import { runDailyRisks } from "@/lib/dailyRisks";
import { markSchedulerRun } from "@/lib/heartbeat";

/**
 * 排程呼叫：執行截止日提醒，以及（到了設定時間時）每週自動週報與每日風險提醒。
 * 需設定 CRON_SECRET，並帶 `Authorization: Bearer <CRON_SECRET>`（Vercel Cron 會自動帶）。
 * 沒設定 CRON_SECRET 時這個端點不存在（404）。
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300; // 自動週報要呼叫 AI

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: NextRequest, secret: string) {
  const got = req.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(got), digest(`Bearer ${secret}`));
}

async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorized(req, secret)) return NextResponse.json({ error: "未授權" }, { status: 401 });
  try {
    const reminders = await runDueReminders();
    const weeklyReports = await runWeeklyReports();
    const dailyRisks = await runDailyRisks();
    await markSchedulerRun("cron");
    return NextResponse.json({ ...reminders, weeklyReports, dailyRisks });
  } catch (e) {
    console.error("[due-reminders] 執行失敗", e);
    return NextResponse.json({ error: "執行失敗" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
