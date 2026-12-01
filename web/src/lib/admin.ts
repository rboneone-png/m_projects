import "server-only";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";

/**
 * 全站管理者：
 * - 設定了 ADMIN_EMAILS（逗號分隔）就只有這些 Email 的使用者是管理者
 * - 沒設定時，最早註冊的使用者是管理者（自建網站通常就是架站的人）
 * 專案的「擁有者」只管自己的專案；AI 的使用權限與次數是全站設定，所以由全站管理者決定。
 */
const adminEmails = () =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export async function isAdmin(user: { id: string; email: string }): Promise<boolean> {
  const emails = adminEmails();
  if (emails.length) return emails.includes(user.email.toLowerCase());
  const first = await db.user.findFirst({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  return first?.id === user.id;
}

/** 非管理者一律當作頁面／API 不存在，不透露管理功能的存在 */
export async function requireAdmin(user: { id: string; email: string }) {
  if (!(await isAdmin(user))) throw new PermissionError("找不到頁面", 404);
}
