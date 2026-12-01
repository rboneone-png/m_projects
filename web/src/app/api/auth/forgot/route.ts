import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str } from "@/lib/api";
import { sendResetEmail } from "@/lib/emailTokens";
import { allowAttempt, clientIp, RULES, waitMessage } from "@/lib/rateLimit";

const tooMany = (s: number) =>
  NextResponse.json({ error: waitMessage(s) }, { status: 429, headers: { "Retry-After": String(s) } });

const MESSAGE = "如果這個 Email 有註冊，你會收到重設密碼的信（1 小時內有效）。";

/** 申請重設密碼：不論帳號是否存在都回同一個訊息 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (ip) {
    const wait = await allowAttempt(`forgot:ip:${ip}`, RULES.forgotIp);
    if (wait) return tooMany(wait);
  }

  const email = str((await readJson(req)).email).toLowerCase().slice(0, 254);
  if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "請填寫有效 Email" }, { status: 400 });

  const wait = await allowAttempt(`mail:${email}`, RULES.mailPerEmail);
  if (wait) return tooMany(wait);

  const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (user) await sendResetEmail(user, "forgot");
  // 帳號不存在時做一次相近的資料庫操作，讓回應時間不透露帳號是否存在（寄信本身在背景進行）
  else await db.emailToken.deleteMany({ where: { email, type: "reset", usedAt: null } });

  return NextResponse.json({ ok: true, message: MESSAGE });
}
