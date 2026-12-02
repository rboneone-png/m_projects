import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { appUrl, sendMailInBackground } from "@/lib/mail";

export type TokenType = "signup" | "reset" | "change_email";
const TTL_MS: Record<TokenType, number> = { signup: 24 * 3600_000, reset: 3600_000, change_email: 24 * 3600_000 };
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

type IssueOpts = { email: string; name?: string; userId?: string; ttlMs?: number };

/** 發新 token，並作廢同類型的舊 token（change_email 以帳號為單位，其他以 Email 為單位） */
async function issue(type: TokenType, { email, name, userId, ttlMs }: IssueOpts) {
  const token = randomBytes(32).toString("base64url");
  const old = type === "change_email" ? { userId, type, usedAt: null } : { email, type, usedAt: null };
  await db.$transaction([
    db.emailToken.deleteMany({ where: old }),
    db.emailToken.create({
      data: { tokenHash: sha256(token), type, email, name, userId, expiresAt: new Date(Date.now() + (ttlMs ?? TTL_MS[type])) },
    }),
  ]);
  return token;
}

const setPasswordLink = (token: string) => appUrl(`/set-password?token=${encodeURIComponent(token)}`);
const NOT_YOU = "如果不是你本人操作，請立即用「忘記密碼」重設密碼。";

/**
 * 管理者產生連結（寄信不通時，管理者自己把連結傳給對方）：
 * - 邀請：建立新帳號的設定密碼連結，3 天內有效；同一 Email 重新產生會讓舊連結失效
 * - 重設：幫既有使用者重設密碼，24 小時內有效；連結綁定帳號 ID（和寄信的重設連結同一套檢查）
 * 都只能使用一次，且資料庫只存雜湊。
 */
export const INVITE_TTL_MS = 3 * 24 * 3600_000;
export const ADMIN_RESET_TTL_MS = 24 * 3600_000;

export async function createInviteLink(email: string, name: string) {
  const token = await issue("signup", { email, name, ttlMs: INVITE_TTL_MS });
  return { link: setPasswordLink(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) };
}

export async function createAdminResetLink(user: { id: string; email: string }) {
  const token = await issue("reset", { email: user.email, userId: user.id, ttlMs: ADMIN_RESET_TTL_MS });
  return { link: setPasswordLink(token), expiresAt: new Date(Date.now() + ADMIN_RESET_TTL_MS) };
}

export async function sendSignupEmail(email: string, name: string) {
  const token = await issue("signup", { email, name });
  sendMailInBackground({
    to: email,
    subject: "完成註冊 M Projects",
    text: `${name} 你好：\n\n請點以下連結設定密碼、完成註冊（24 小時內有效）：\n${setPasswordLink(token)}\n\n如果不是你本人申請，請忽略這封信。`,
  });
}

/** 重設密碼連結綁定帳號 ID：之後改了 Email，舊連結也不會套用到別人 */
export async function sendResetEmail(user: { id: string; email: string }, reason: "forgot" | "already-registered") {
  const token = await issue("reset", { email: user.email, userId: user.id });
  const intro =
    reason === "already-registered"
      ? "有人用這個 Email 申請註冊，但你已經有帳號了。\n若是你本人，請直接登入；忘記密碼的話可以用以下連結重設。"
      : "我們收到重設密碼的申請。";
  sendMailInBackground({
    to: user.email,
    subject: reason === "already-registered" ? "你已經有 M Projects 帳號" : "重設 M Projects 密碼",
    text: `${intro}\n\n重設密碼連結（1 小時內有效，只能使用一次）：\n${setPasswordLink(token)}\n\n如果不是你本人申請，請忽略這封信，密碼不會被變更。`,
  });
}

/** 變更 Email：確認信寄到新信箱（舊信箱的通知由呼叫端另外寄，不論新 Email 是否已被使用） */
export async function sendChangeEmail(user: { id: string; email: string; name: string }, newEmail: string) {
  const token = await issue("change_email", { email: newEmail, userId: user.id });
  sendMailInBackground({
    to: newEmail,
    subject: "確認變更 M Projects 登入 Email",
    text: `${user.name} 你好：\n\n請點以下連結，確認把登入 Email 改為 ${newEmail}（24 小時內有效）：\n${appUrl(`/confirm-email?token=${encodeURIComponent(token)}`)}\n\n如果不是你本人申請，請忽略這封信。`,
  });
}

export function notifyEmailChangeRequested(oldEmail: string, newEmail: string) {
  sendMailInBackground({
    to: oldEmail,
    subject: "有人申請變更你的 M Projects 登入 Email",
    text: `我們收到把登入 Email 改為 ${newEmail} 的申請，需要在新信箱點連結確認後才會生效。\n\n${NOT_YOU}\n${appUrl("/forgot")}`,
  });
}

export function notifyEmailChanged(oldEmail: string, newEmail: string) {
  sendMailInBackground({
    to: oldEmail,
    subject: "你的 M Projects 登入 Email 已變更",
    text: `你的登入 Email 已改為 ${newEmail}，之後請用新 Email 登入。\n\n如果不是你本人操作，請盡快聯絡管理員。`,
  });
}

export function notifyGoogleLinked(email: string, googleEmail: string) {
  sendMailInBackground({
    to: email,
    subject: "你的 M Projects 帳號已連結 Google",
    text: `你的帳號已連結 Google 帳號 ${googleEmail}，之後可以用 Google 登入。\n\n${NOT_YOU}\n${appUrl("/forgot")}`,
  });
}

export function notifyPasswordChanged(email: string) {
  sendMailInBackground({
    to: email,
    subject: "你的 M Projects 密碼已變更",
    text: `你的密碼剛剛已變更，其他裝置都已登出。\n\n${NOT_YOU}\n${appUrl("/forgot")}`,
  });
}

/** 只查看、不使用（給頁面顯示用） */
export async function peekToken(token: string) {
  if (!token) return null;
  const t = await db.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!t || t.usedAt || t.expiresAt < new Date()) return null;
  return { type: t.type as TokenType, email: t.email, name: t.name, userId: t.userId };
}

/**
 * 使用 token（只能成功一次）。在交易中呼叫，和建立帳號／改密碼一起成功或失敗。
 * 用 updateMany 加條件，兩個請求同時使用時只有一個會成功。
 */
export async function consumeToken(tx: Pick<typeof db, "emailToken">, token: string) {
  const tokenHash = sha256(token);
  const { count } = await tx.emailToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  const t = await tx.emailToken.findUniqueOrThrow({ where: { tokenHash } });
  return { type: t.type as TokenType, email: t.email, name: t.name, userId: t.userId };
}
