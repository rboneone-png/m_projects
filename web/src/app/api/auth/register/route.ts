import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str } from "@/lib/api";
import { sendResetEmail, sendSignupEmail } from "@/lib/emailTokens";
import { allowAttempt, clientIp, RULES, waitMessage } from "@/lib/rateLimit";
import { isRegistrationOpen, REGISTRATION_CLOSED_MESSAGE } from "@/lib/registration";

const tooMany = (s: number) =>
  NextResponse.json({ error: waitMessage(s) }, { status: 429, headers: { "Retry-After": String(s) } });

/**
 * 註冊第一步：只收姓名與 Email，寄出驗證信；點連結設定密碼後才建立帳號。
 * 不論 Email 是否已註冊都回同一個訊息，不洩漏帳號是否存在。
 */
export async function POST(req: Request) {
  if (!(await isRegistrationOpen())) return NextResponse.json({ error: REGISTRATION_CLOSED_MESSAGE }, { status: 403 });
  const ip = clientIp(req);
  if (ip) {
    const wait = await allowAttempt(`register:ip:${ip}`, RULES.registerIp);
    if (wait) return tooMany(wait);
  }

  const body = await readJson(req);
  const name = str(body.name).slice(0, 100);
  const email = str(body.email).toLowerCase().slice(0, 254);
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "請填寫姓名與有效 Email" }, { status: 400 });

  // 同一個 Email 每小時收信上限（不論帳號是否存在都計，避免被拿來寄信騷擾）
  const wait = await allowAttempt(`mail:${email}`, RULES.mailPerEmail);
  if (wait) return tooMany(wait);

  const exists = await db.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (exists) await sendResetEmail(exists, "already-registered");
  else await sendSignupEmail(email, name);

  return NextResponse.json({ ok: true, message: "已寄出驗證信，請到信箱點連結完成註冊。" });
}
