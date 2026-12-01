import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { destroyOtherSessions, hashPassword } from "@/lib/auth";
import { readJson, withUser } from "@/lib/api";
import { checkCurrentPassword } from "@/lib/account";
import { notifyPasswordChanged } from "@/lib/emailTokens";

/** 修改密碼：需輸入目前密碼；成功後登出其他裝置並寄通知信 */
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const current = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const next = typeof body.newPassword === "string" ? body.newPassword : "";

  if (next.length < 8) return NextResponse.json({ error: "新密碼至少 8 個字元" }, { status: 400 });
  if (next.length > 200) return NextResponse.json({ error: "新密碼最多 200 個字元" }, { status: 400 });

  const denied = await checkCurrentPassword(user.id, current);
  if (denied) return denied;
  if (current === next) return NextResponse.json({ error: "新密碼不能和目前密碼相同" }, { status: 400 });

  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  await destroyOtherSessions(user.id);
  // 還沒用的重設密碼連結作廢
  await db.emailToken.deleteMany({ where: { userId: user.id, type: "reset", usedAt: null } });
  notifyPasswordChanged(user.email);
  return NextResponse.json({ ok: true, message: "密碼已更新，其他裝置已登出。" });
});
