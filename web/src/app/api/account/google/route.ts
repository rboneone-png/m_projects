import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { checkCurrentPassword } from "@/lib/account";

/**
 * 取消連結 Google：需輸入目前密碼。
 * 沒有密碼的帳號（只用 Google 登入）不能取消，否則會無法登入；checkCurrentPassword 會回提示訊息。
 */
export const DELETE = withUser(async (user, req) => {
  const { currentPassword } = await readJson(req);
  const denied = await checkCurrentPassword(user.id, typeof currentPassword === "string" ? currentPassword : "");
  if (denied) return denied;
  const { count } = await db.oAuthAccount.deleteMany({ where: { userId: user.id, provider: "google" } });
  if (!count) return NextResponse.json({ error: "沒有連結 Google 帳號" }, { status: 400 });
  return NextResponse.json({ ok: true, message: "已取消連結 Google 帳號。" });
});
