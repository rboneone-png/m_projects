import "server-only";
import { db } from "@/lib/db";

/**
 * 是否開放自行註冊（Email 註冊與 Google 登入建立新帳號都算）。
 * 關閉後新使用者只能由管理者產生邀請連結加入；已有帳號的人照常登入。
 * 預設開放；環境變數 REGISTRATION=invite 可改成預設關閉；管理頁的設定優先。
 */
export const REGISTRATION_CLOSED_MESSAGE = "目前不開放自行註冊，請聯絡網站管理者取得邀請連結";

export async function isRegistrationOpen(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "auth.registration" } });
  if (row) return row.value !== "closed";
  return process.env.REGISTRATION?.trim().toLowerCase() !== "invite";
}

export async function setRegistrationOpen(open: boolean) {
  const value = open ? "open" : "closed";
  await db.setting.upsert({ where: { key: "auth.registration" }, create: { key: "auth.registration", value }, update: { value } });
}
