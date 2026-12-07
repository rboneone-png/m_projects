import "server-only";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";

/**
 * 全站管理者：
 * - 管理者可在「管理 → 使用者」把人設成「管理者」或「一般使用者」（User.role）；明確設定的角色優先
 * - 沒設定過角色（role 為空）的人沿用舊規則：設了 ADMIN_EMAILS（逗號分隔）就只有這些 Email 是管理者；
 *   沒設定時，最早註冊的使用者是管理者（自建網站通常就是架站的人）
 * 專案的「擁有者」只管自己的專案；AI 的使用權限與次數是全站設定，所以由全站管理者決定。
 */
const adminEmails = () =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

type Candidate = { id: string; email: string; role?: string | null };

/** 純判斷：role 明確設定就照設定；否則用舊規則（firstId＝最早註冊者） */
export function adminByRule(u: Candidate, firstId: string | undefined): boolean {
  if (u.role === "admin") return true;
  if (u.role === "user") return false;
  const emails = adminEmails();
  if (emails.length) return emails.includes(u.email.toLowerCase());
  return firstId === u.id;
}

const firstUserId = async () =>
  (await db.user.findFirst({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } }))?.id;

export async function isAdmin(user: { id: string; email: string }): Promise<boolean> {
  const row = await db.user.findUnique({ where: { id: user.id }, select: { role: true } });
  const role = row?.role ?? null;
  if (role === "admin") return true;
  if (role === "user") return false;
  return adminByRule({ ...user, role }, await firstUserId());
}

/** 目前所有管理者的 id（用來擋「移除最後一位管理者」） */
export async function adminIds(): Promise<string[]> {
  const [users, first] = await Promise.all([
    db.user.findMany({ select: { id: true, email: true, role: true } }),
    firstUserId(),
  ]);
  return users.filter((u) => adminByRule(u, first)).map((u) => u.id);
}

/** 非管理者一律當作頁面／API 不存在，不透露管理功能的存在 */
export async function requireAdmin(user: { id: string; email: string }) {
  if (!(await isAdmin(user))) throw new PermissionError("找不到頁面", 404);
}
