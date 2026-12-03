import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";

export { hashPassword, verifyPassword } from "@/lib/password";

export const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;

export type CurrentUser = { id: string; name: string; email: string };

// ---- Session ----
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  await db.session.create({ data: { tokenHash: sha256(token), userId, expiresAt, userAgent } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

/** 登出同一帳號的其他裝置（保留目前這個 session） */
export async function destroyOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  await db.session.deleteMany({
    where: { userId, ...(token ? { NOT: { tokenHash: sha256(token) } } : {}) },
  });
}

/** 目前這個瀏覽器的 session id（沒登入是 null） */
export async function currentSessionId() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (await db.session.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true } }))?.id ?? null;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  void touchLastSeen(session.user.id);
  return session.user;
}

const SEEN_INTERVAL_MS = 5 * 60_000;
const seenCache = new Map<string, number>();

/** 記錄最後使用時間：同一個程序內 5 分鐘最多寫一次資料庫；失敗不影響請求 */
async function touchLastSeen(userId: string) {
  const now = Date.now();
  if (now - (seenCache.get(userId) ?? 0) < SEEN_INTERVAL_MS) return;
  seenCache.set(userId, now);
  try {
    await db.user.update({ where: { id: userId }, data: { lastSeenAt: new Date(now) } });
  } catch {}
}
