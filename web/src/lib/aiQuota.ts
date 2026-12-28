import "server-only";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { addDays, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import { PermissionError } from "@/lib/permissions";

/**
 * AI 使用權限與每日次數。
 * - 全站預設（管理者在 /admin/ai 設定）：預設開放或禁用、每人每天幾次（0＝不限）
 * - 每個使用者可以個別覆寫：開放／禁用、每天幾次
 * - 管理者本人不受限制
 * - 計次：AI 助理每問一次、手動產生一份週報各算 1 次；系統自動執行的對話摘要與每週自動週報不算
 */
export type Access = "allowed" | "blocked";
export const ACCESS_VALUES = ["default", "allowed", "blocked"] as const;

const envLimit = () => {
  const n = Number(process.env.AI_DEFAULT_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 && process.env.AI_DEFAULT_DAILY_LIMIT?.trim() ? n : 20;
};

export async function getAiDefaults(): Promise<{ access: Access; dailyLimit: number }> {
  const rows = await db.setting.findMany({ where: { key: { in: ["ai.defaultAccess", "ai.defaultDailyLimit"] } } });
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const limit = Number(m.get("ai.defaultDailyLimit"));
  return {
    access: m.get("ai.defaultAccess") === "blocked" ? "blocked" : "allowed",
    dailyLimit: m.has("ai.defaultDailyLimit") && Number.isInteger(limit) && limit >= 0 ? limit : envLimit(),
  };
}

export async function setAiDefaults(patch: { access?: Access; dailyLimit?: number }) {
  const set = (key: string, value: string) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  if (patch.access) await set("ai.defaultAccess", patch.access);
  if (patch.dailyLimit !== undefined) await set("ai.defaultDailyLimit", String(patch.dailyLimit));
}

export const aiDay = (now = new Date()) => todayIn(reminderTimeZone(), now);

export type Quota = {
  allowed: boolean;
  reason?: "blocked";
  /** 每天上限；0＝不限 */
  limit: number;
  used: number;
  /** 今天還剩幾次；不限時為 null */
  remaining: number | null;
  admin: boolean;
};

/** 這位使用者現在的 AI 使用狀態 */
export async function quotaFor(user: { id: string; email: string }): Promise<Quota> {
  const [row, usage, defaults, admin] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { aiAccess: true, aiDailyLimit: true } }),
    db.aiUsage.findUnique({ where: { userId_day: { userId: user.id, day: aiDay() } } }),
    getAiDefaults(),
    isAdmin(user),
  ]);
  const used = usage?.count ?? 0;
  if (admin) return { allowed: true, limit: 0, used, remaining: null, admin };
  const access: Access = row.aiAccess === "allowed" || row.aiAccess === "blocked" ? row.aiAccess : defaults.access;
  const limit = row.aiDailyLimit ?? defaults.dailyLimit;
  if (access === "blocked") return { allowed: false, reason: "blocked", limit, used, remaining: 0, admin };
  const remaining = limit === 0 ? null : Math.max(0, limit - used);
  return { allowed: remaining === null || remaining > 0, limit, used, remaining, admin };
}

const blockedError = () => new PermissionError("管理者尚未開放你使用 AI 功能，需要的話請聯絡管理者", 403);
const limitError = (limit: number) => new PermissionError(`你今天的 AI 使用次數已用完（每天 ${limit} 次），明天再試，或請管理者調整`, 429);

/** 只檢查、不計次（要先檢查其他限制再計次時用） */
export async function assertAiAllowed(user: { id: string; email: string }) {
  const q = await quotaFor(user);
  if (q.reason === "blocked") throw blockedError();
  if (!q.allowed) throw limitError(q.limit);
}

/**
 * 檢查並計 1 次。計次用資料庫的原子更新（count < 上限才加 1），同時送出多個請求也不會超過上限。
 * 失敗丟 PermissionError：403（未開放）、429（今天用完）。
 */
export async function consumeAiRequest(user: { id: string; email: string }) {
  const q = await quotaFor(user);
  if (q.reason === "blocked") throw blockedError();
  const day = aiDay();
  const key = { userId_day: { userId: user.id, day } };
  // 同一天第一批請求同時進來時，可能兩邊都想建立當天的用量列；撞到唯一鍵就當作已經有了
  if (!(await db.aiUsage.findUnique({ where: key }))) {
    await db.aiUsage.create({ data: { userId: user.id, day, count: 0 } }).catch((e: { code?: string }) => {
      if (e?.code !== "P2002") throw e;
    });
  }
  if (q.limit === 0) {
    await db.aiUsage.update({ where: key, data: { count: { increment: 1 } } });
    return;
  }
  const { count } = await db.aiUsage.updateMany({
    where: { userId: user.id, day, count: { lt: q.limit } },
    data: { count: { increment: 1 } },
  });
  if (!count) throw limitError(q.limit);
}

/** 管理頁需要的全部資料：全站預設、每位使用者的設定與今天／最近 7 天的用量 */
export async function loadAdminAi() {
  const day = aiDay();
  const [defaults, users, usage] = await Promise.all([
    getAiDefaults(),
    db.user.findMany({
      select: { id: true, name: true, email: true, aiAccess: true, aiDailyLimit: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.aiUsage.findMany({ where: { day: { gte: addDays(day, -6) } }, select: { userId: true, day: true, count: true } }),
  ]);
  const rows = await Promise.all(
    users.map(async (u) => {
      const mine = usage.filter((x) => x.userId === u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        access: u.aiAccess,
        dailyLimit: u.aiDailyLimit,
        admin: await isAdmin(u),
        today: mine.find((x) => x.day === day)?.count ?? 0,
        week: mine.reduce((n, x) => n + x.count, 0),
      };
    }),
  );
  return { defaults, day, users: rows };
}

