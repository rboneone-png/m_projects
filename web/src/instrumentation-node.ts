/**
 * 內建排程（自架 `next start` 時可用）：設定 REMINDER_INTERVAL_MINUTES 後，每隔幾分鐘執行一次截止日提醒與每週自動週報。
 * 部署在 serverless（例如 Vercel）時不要用這個，改用外部排程呼叫 /api/cron/due-reminders。
 * 多台伺服器同時跑也不會重複通知（資料庫唯一索引擋住）。
 */
import { runDueReminders } from "@/lib/reminders";
import { runWeeklyReports } from "@/lib/weeklyReports";
import { runDailyRisks } from "@/lib/dailyRisks";
import { markSchedulerRun } from "@/lib/heartbeat";

const minutes = Number(process.env.REMINDER_INTERVAL_MINUTES);
if (Number.isFinite(minutes) && minutes > 0) {
  let running = false; // 上一輪（可能在等 AI）還沒結束就不重疊執行
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runDueReminders();
      if (r.sent) console.log(`[due-reminders] 已發出 ${r.sent} 則提醒`);
      const w = await runWeeklyReports();
      if (w.generated || w.failed) console.log(`[weekly-report] 產生 ${w.generated} 份、失敗 ${w.failed} 份`);
      const d = await runDailyRisks();
      if (d.alerted || d.failed) console.log(`[daily-risk] 提醒 ${d.alerted} 個專案、失敗 ${d.failed} 個`);
    } catch (e) {
      console.error("[scheduler] 執行失敗", e);
    } finally {
      running = false;
      await markSchedulerRun("builtin");
    }
  };
  const ms = Math.max(minutes * 60_000, 1_000);
  setTimeout(run, Math.min(ms, 10_000)); // 伺服器啟動後稍等再跑第一次
  setInterval(run, ms).unref();
  console.log(`[due-reminders] 內建排程已啟用：每 ${minutes} 分鐘`);
}
