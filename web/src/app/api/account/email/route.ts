import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";
import { checkCurrentPassword, isEmail } from "@/lib/account";
import { notifyEmailChangeRequested, sendChangeEmail } from "@/lib/emailTokens";
import { allowAttempt, RULES, waitMessage } from "@/lib/rateLimit";

const MESSAGE = "已寄出確認信到新信箱，點信中的連結確認後才會生效。";

/**
 * 申請變更登入 Email：需輸入目前密碼。確認信寄到新信箱、通知寄到舊信箱。
 * 新 Email 已被別人使用時回應相同（不寄確認信），不洩漏帳號是否存在。
 */
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const newEmail = str(body.newEmail).toLowerCase().slice(0, 254);
  const password = typeof body.currentPassword === "string" ? body.currentPassword : "";

  if (!isEmail(newEmail)) return NextResponse.json({ error: "請填寫有效 Email" }, { status: 400 });
  if (newEmail === user.email) return NextResponse.json({ error: "這就是你目前的 Email" }, { status: 400 });

  const denied = await checkCurrentPassword(user.id, password);
  if (denied) return denied;

  const wait = await allowAttempt(`mail:${newEmail}`, RULES.mailPerEmail);
  if (wait)
    return NextResponse.json({ error: waitMessage(wait) }, { status: 429, headers: { "Retry-After": String(wait) } });

  const taken = await db.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, name: true } });
  if (!taken) await sendChangeEmail(me, newEmail);
  // 已被使用：做一次相近的資料庫操作（同時取消先前未確認的申請），讓回應時間不透露 Email 是否已註冊
  else await db.emailToken.deleteMany({ where: { userId: me.id, type: "change_email", usedAt: null } });
  // 不論新 Email 是否已被使用都通知舊信箱，申請人無法從自己的信箱推斷別人是否註冊
  notifyEmailChangeRequested(me.email, newEmail);

  return NextResponse.json({ ok: true, message: MESSAGE });
});
