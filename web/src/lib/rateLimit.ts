import "server-only";
import { db } from "@/lib/db";

/**
 * 以資料庫計數的失敗次數限制：視窗內失敗達 max 次就鎖定 lockMs。
 * 存在資料庫，伺服器重啟或多台機器都有效。
 */
export type Rule = { max: number; windowMs: number; lockMs: number };

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const MIN = 60_000;

export const RULES = {
  // 同一帳號：預設 15 分鐘內失敗 5 次 → 鎖 15 分鐘
  loginAccount: {
    max: num(process.env.LOGIN_MAX_ATTEMPTS, 5),
    windowMs: num(process.env.LOGIN_WINDOW_MINUTES, 15) * MIN,
    lockMs: num(process.env.LOGIN_LOCK_MINUTES, 15) * MIN,
  },
  // 同一 IP：失敗 20 次 → 鎖 15 分鐘（擋同一來源猜很多帳號）
  loginIp: {
    max: num(process.env.LOGIN_IP_MAX_ATTEMPTS, 20),
    windowMs: num(process.env.LOGIN_WINDOW_MINUTES, 15) * MIN,
    lockMs: num(process.env.LOGIN_LOCK_MINUTES, 15) * MIN,
  },
  // 同一 IP 註冊：每小時 10 次
  registerIp: { max: num(process.env.REGISTER_IP_MAX_PER_HOUR, 10), windowMs: 60 * MIN, lockMs: 60 * MIN },
  // 同一 IP 申請重設密碼：每小時 10 次
  forgotIp: { max: num(process.env.REGISTER_IP_MAX_PER_HOUR, 10), windowMs: 60 * MIN, lockMs: 60 * MIN },
  // 同一 Email 收信（註冊驗證、重設密碼）：每小時 3 封，避免被拿來寄信騷擾
  mailPerEmail: { max: num(process.env.MAIL_MAX_PER_HOUR, 3), windowMs: 60 * MIN, lockMs: 60 * MIN },
  // 同一專案產生 AI 週報：每小時 10 次（每次都要呼叫 Claude，避免成本失控）
  reportProject: { max: num(process.env.REPORT_MAX_PER_HOUR, 10), windowMs: 60 * MIN, lockMs: 60 * MIN },
} satisfies Record<string, Rule>;

/**
 * 「次數上限」型的限制（註冊、寄信）：上限 N 代表允許 N 次，第 N+1 次才擋。
 * 回傳 0 表示放行，否則為需等待秒數。
 */
export async function allowAttempt(key: string, rule: Rule): Promise<number> {
  const wait = await lockedFor(key);
  if (wait) return wait;
  await hit(key, rule);
  return 0;
}

/** 目前是否鎖定；回傳還要等幾秒（0 表示沒鎖） */
export async function lockedFor(key: string): Promise<number> {
  const row = await db.rateLimit.findUnique({ where: { key } });
  if (!row?.lockedUntil) return 0;
  const ms = row.lockedUntil.getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

/** 記一次失敗（或一次嘗試）；超過上限就上鎖。回傳上鎖秒數（0 表示未鎖）。 */
export async function hit(key: string, rule: Rule): Promise<number> {
  const now = new Date();
  const row = await db.$transaction(async (tx) => {
    const cur = await tx.rateLimit.findUnique({ where: { key } });
    const expired = !cur || now.getTime() - cur.windowStart.getTime() > rule.windowMs;
    const count = expired ? 1 : cur.count + 1;
    const lockedUntil = count >= rule.max ? new Date(now.getTime() + rule.lockMs) : expired ? null : cur.lockedUntil;
    return tx.rateLimit.upsert({
      where: { key },
      create: { key, count, windowStart: now, lockedUntil },
      // 上鎖後重新計算視窗，解鎖後從 0 開始
      update: count >= rule.max
        ? { count: 0, windowStart: now, lockedUntil }
        : { count, ...(expired ? { windowStart: now, lockedUntil: null } : {}) },
    });
  });
  if (Math.random() < 0.01) void cleanup(); // 偶爾清掉過期資料
  return row.lockedUntil && row.lockedUntil > now ? Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000) : 0;
}

export async function reset(key: string) {
  await db.rateLimit.deleteMany({ where: { key } });
}

async function cleanup() {
  const old = new Date(Date.now() - 24 * 60 * MIN);
  await db.rateLimit
    .deleteMany({ where: { windowStart: { lt: old }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }] } })
    .catch(() => {});
}

/**
 * 取得用戶端 IP。只有設定 TRUSTED_IP_HEADER（例如部署在會覆寫該標頭的反向代理後面）才讀取；
 * 否則回傳 null、不做 IP 限制——直接相信 X-Forwarded-For 會讓攻擊者偽造別人的 IP 把對方鎖住。
 */
export function clientIp(req: Request): string | null {
  const header = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (!header) return null;
  const v = req.headers.get(header);
  // X-Forwarded-For 可能是 "client, proxy1, proxy2"，取最左邊（由可信代理寫入）
  const ip = v?.split(",")[0]?.trim();
  return ip ? ip.slice(0, 64) : null;
}

export const waitMessage = (seconds: number) =>
  `嘗試次數過多，請 ${seconds >= 60 ? `${Math.ceil(seconds / 60)} 分鐘` : `${seconds} 秒`}後再試`;
