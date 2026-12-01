import "server-only";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import { hit, lockedFor, reset, RULES, waitMessage } from "@/lib/rateLimit";

/**
 * 敏感操作前確認目前密碼。猜錯也計次鎖定：避免別人拿到登入狀態（例如沒登出的電腦）後試密碼。
 * 通過回傳 null；否則回傳要直接回給前端的錯誤回應。
 */
export async function checkCurrentPassword(userId: string, password: string): Promise<NextResponse | null> {
  const key = `account:password:${userId}`;
  const tooMany = (s: number) =>
    NextResponse.json({ error: waitMessage(s) }, { status: 429, headers: { "Retry-After": String(s) } });

  const wait = await lockedFor(key);
  if (wait) return tooMany(wait);

  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (user && !user.passwordHash) return NextResponse.json({ error: NO_PASSWORD_MESSAGE }, { status: 400 });
  if (user?.passwordHash && password && (await verifyPassword(password, user.passwordHash))) {
    await reset(key);
    return null;
  }
  const locked = await hit(key, RULES.loginAccount);
  if (locked) return tooMany(locked);
  // 用 400 而不是 401：401 代表沒登入，前端會當成被登出
  return NextResponse.json({ error: "目前密碼不正確" }, { status: 400 });
}

export const NO_PASSWORD_MESSAGE = "你的帳號還沒有密碼（目前用 Google 登入），請先用「忘記密碼」寄信設定密碼。";

export const isEmail = (s: string) => /^\S+@\S+\.\S+$/.test(s);
