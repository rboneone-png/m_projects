import { db } from "@/lib/db";
import { toCsv } from "@/lib/export";
import { adminIds } from "@/lib/admin";
import { ROLE_LABELS, USER_CSV_HEADERS, withAdminUsers } from "@/lib/adminUsers";

// 匯出使用者清單 CSV（姓名、Email、角色、建立時間）；不含密碼
export const GET = withAdminUsers(async () => {
  const [users, admins] = await Promise.all([db.user.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }), adminIds()]);
  const set = new Set(admins);
  const body = toCsv([USER_CSV_HEADERS, ...users.map((u) => [u.name, u.email, ROLE_LABELS[set.has(u.id) ? "admin" : "user"], u.jobFunction, u.createdAt.toISOString().slice(0, 10)])]);
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="users.csv"' } });
});
