import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { appUrl, sendMailInBackground } from "@/lib/mail";

export type TokenType = "signup" | "reset";
const TTL_MS: Record<TokenType, number> = { signup: 24 * 3600_000, reset: 3600_000 };
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 發新 token；同一 Email、同類型的舊 token 同時作廢 */
async function issue(type: TokenType, email: string, name?: string) {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.emailToken.deleteMany({ where: { email, type, usedAt: null } }),
    db.emailToken.create({
      data: { tokenHash: sha256(token), type, email, name, expiresAt: new Date(Date.now() + TTL_MS[type]) },
    }),
  ]);
  return token;
}

const link = (token: string) => appUrl(`/set-password?token=${encodeURIComponent(token)}`);

export async function sendSignupEmail(email: string, name: string) {
  const token = await issue("signup", email, name);
  sendMailInBackground({
    to: email,
    subject: "完成註冊 M Projects",
    text: `${name} 你好：\n\n請點以下連結設定密碼、完成註冊（24 小時內有效）：\n${link(token)}\n\n如果不是你本人申請，請忽略這封信。`,
  });
}

export async function sendResetEmail(email: string, reason: "forgot" | "already-registered") {
  const token = await issue("reset", email);
  const intro =
    reason === "already-registered"
      ? "有人用這個 Email 申請註冊，但你已經有帳號了。\n若是你本人，請直接登入；忘記密碼的話可以用以下連結重設。"
      : "我們收到重設密碼的申請。";
  sendMailInBackground({
    to: email,
    subject: reason === "already-registered" ? "你已經有 M Projects 帳號" : "重設 M Projects 密碼",
    text: `${intro}\n\n重設密碼連結（1 小時內有效，只能使用一次）：\n${link(token)}\n\n如果不是你本人申請，請忽略這封信，密碼不會被變更。`,
  });
}

/** 只查看、不使用（給設定密碼頁面顯示用） */
export async function peekToken(token: string) {
  if (!token) return null;
  const t = await db.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!t || t.usedAt || t.expiresAt < new Date()) return null;
  return { type: t.type as TokenType, email: t.email, name: t.name };
}

/**
 * 使用 token（只能成功一次）。在交易中呼叫，和建立帳號／改密碼一起成功或失敗。
 * 用 updateMany 加條件，兩個請求同時使用時只有一個會成功。
 */
export async function consumeToken(
  tx: Pick<typeof db, "emailToken">,
  token: string,
): Promise<{ type: TokenType; email: string; name: string | null } | null> {
  const tokenHash = sha256(token);
  const { count } = await tx.emailToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  const t = await tx.emailToken.findUniqueOrThrow({ where: { tokenHash } });
  return { type: t.type as TokenType, email: t.email, name: t.name };
}
