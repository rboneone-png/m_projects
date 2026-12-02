import "server-only";
import { db } from "@/lib/db";

const KEY = "scheduler.last";

/** 排程（內建計時器或外部 cron）每跑一輪就記一筆，管理頁的「系統狀態」用來判斷排程有沒有在動 */
export async function markSchedulerRun(source: "builtin" | "cron") {
  try {
    const value = JSON.stringify({ at: new Date().toISOString(), source });
    await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  } catch (e) {
    console.error("[heartbeat] 寫入失敗", e);
  }
}

export async function lastSchedulerRun(): Promise<{ at: string; source: string } | null> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  if (!row) return null;
  try {
    const v = JSON.parse(row.value);
    return typeof v?.at === "string" ? { at: v.at, source: String(v.source) } : null;
  } catch {
    return null;
  }
}
