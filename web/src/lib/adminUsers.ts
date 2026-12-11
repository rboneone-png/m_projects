import "server-only";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { adminIds, requireAdmin } from "@/lib/admin";
import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth";
import { parseCsv } from "@/lib/csv";

export type SiteRole = "admin" | "user";
export const ROLE_LABELS: Record<SiteRole, string> = { admin: "管理者", user: "使用者" };

/** 管理使用者時的業務錯誤（帶 HTTP 狀態），由路由轉成 JSON 回應 */
export class AdminUserError extends Error {
  constructor(message: string, public status: 400 | 404 | 409 = 400) {
    super(message);
  }
}

export const EMAIL_RE = /^\S+@\S+\.\S+$/;

/** 「CSV 角色」文字 → 角色；空白回 undefined（不變更／預設使用者） */
export function parseRoleText(s: string): SiteRole | undefined | null {
  const t = s.trim().toLowerCase();
  if (!t) return undefined;
  if (["管理者", "管理員", "admin", "administrator"].includes(t)) return "admin";
  if (["使用者", "一般使用者", "user", "member"].includes(t)) return "user";
  return null; // 無法辨識
}

/** 這次異動會不會讓網站沒有任何管理者？（把 targetId 改成 nextRole，或刪除它） */
async function assertKeepsAnAdmin(targetId: string, nextRole: SiteRole | "deleted") {
  const ids = await adminIds();
  if (ids.includes(targetId) && nextRole !== "admin" && ids.filter((i) => i !== targetId).length === 0)
    throw new AdminUserError("網站至少要保留一位管理者", 409);
}

export const JOB_MAX = 40;

export async function createUserByAdmin(input: { name: string; email: string; role: SiteRole; jobFunction?: string; password?: string }) {
  if (await db.user.findUnique({ where: { email: input.email }, select: { id: true } }))
    throw new AdminUserError("這個 Email 已經有帳號了", 409);
  const user = await db.user.create({
    data: { name: input.name, email: input.email, role: input.role, jobFunction: input.jobFunction ?? "", passwordHash: input.password ? await hashPassword(input.password) : null },
    select: { id: true, name: true, email: true, role: true, jobFunction: true },
  });
  return user;
}

export async function updateUserByAdmin(actorId: string, id: string, patch: { name?: string; email?: string; role?: SiteRole; jobFunction?: string }) {
  const target = await db.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) throw new AdminUserError("找不到使用者", 404);
  if (patch.role) {
    if (id === actorId && patch.role !== "admin") throw new AdminUserError("不能把自己降為使用者，請請其他管理者處理", 409);
    await assertKeepsAnAdmin(id, patch.role);
  }
  if (patch.email) {
    const dup = await db.user.findUnique({ where: { email: patch.email }, select: { id: true } });
    if (dup && dup.id !== id) throw new AdminUserError("這個 Email 已經被別人使用", 409);
  }
  const before = await db.user.findUniqueOrThrow({ where: { id }, select: { name: true } });
  const updated = await db.user.update({ where: { id }, data: patch, select: { id: true, name: true, email: true, role: true, jobFunction: true } });
  // 機構專案的 PM／負責人是用姓名記的：使用者改名時一起改，案子才不會失去對應
  if (patch.name && patch.name !== before.name) {
    await db.$transaction([
      db.mechProject.updateMany({ where: { pm: before.name }, data: { pm: patch.name } }),
      db.mechProject.updateMany({ where: { owner: before.name }, data: { owner: patch.name } }),
      db.mechTask.updateMany({ where: { owner: before.name }, data: { owner: patch.name } }),
    ]);
  }
  return updated;
}

export async function deleteUserByAdmin(actorId: string, id: string) {
  if (id === actorId) throw new AdminUserError("不能刪除自己的帳號", 409);
  const target = await db.user.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!target) throw new AdminUserError("找不到使用者", 404);
  await assertKeepsAnAdmin(id, "deleted");
  // 他是唯一擁有者的專案：刪掉他會讓專案沒人管，請先轉移擁有者或刪除專案
  const owned = await db.projectMember.findMany({ where: { userId: id, role: "owner" }, select: { project: { select: { id: true, name: true, members: { where: { role: "owner" }, select: { userId: true } } } } } });
  const sole = owned.filter((m) => m.project.members.length === 1).map((m) => m.project.name);
  if (sole.length) throw new AdminUserError(`${target.name} 是這些專案唯一的擁有者：${sole.slice(0, 5).join("、")}${sole.length > 5 ? " 等" : ""}。請先轉移擁有者或刪除專案`, 409);
  await db.user.delete({ where: { id } }); // 工作階段、成員資格、通知等跟著刪；他留下的任務／留言保留，作者顯示為「已刪除的使用者」
}

export const USER_CSV_HEADERS = ["姓名", "Email", "角色", "職能", "建立時間"];
export const IMPORT_USER_LIMIT = 500;

export type UserImportResult = { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean };

/** 匯入使用者 CSV（姓名、Email、角色）：Email 已存在就更新姓名與角色，不存在就新增（沒有密碼，之後用「產生重設連結」交給對方）。不會刪除任何人。 */
export async function importUsers(actorId: string, csv: string, dryRun: boolean): Promise<UserImportResult> {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new AdminUserError("沒有資料列（第一列要是標題：姓名、Email、角色）");
  if (rows.length - 1 > IMPORT_USER_LIMIT) throw new AdminUserError(`一次最多匯入 ${IMPORT_USER_LIMIT} 位`);
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (names: string[]) => head.findIndex((h) => names.includes(h));
  const iName = col(["姓名", "名稱", "name"]);
  const iMail = col(["email", "e-mail", "電子郵件", "信箱"]);
  const iRole = col(["角色", "權限", "role"]);
  const iJob = col(["職能", "職務", "job", "jobfunction"]);
  if (iName < 0 || iMail < 0) throw new AdminUserError("標題列要有「姓名」與「Email」欄");

  const users = await db.user.findMany({ select: { id: true, email: true, role: true } });
  const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
  const admins = new Set(await adminIds());
  const res: UserImportResult = { created: 0, updated: 0, errors: [], dryRun };
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const row = i + 1;
    const err = (message: string) => res.errors.push({ row, message });
    const name = (r[iName] ?? "").trim();
    const email = (r[iMail] ?? "").trim().toLowerCase();
    const role = iRole >= 0 ? parseRoleText(r[iRole] ?? "") : undefined;
    const job = iJob >= 0 ? (r[iJob] ?? "").trim() : undefined; // 欄位有但空白＝清除職能；沒有這欄＝不動
    if (job !== undefined && job.length > JOB_MAX) { err(`職能最多 ${JOB_MAX} 字`); continue; }
    if (!name || name.length > 100) { err("姓名要 1～100 字"); continue; }
    if (!EMAIL_RE.test(email) || email.length > 254) { err("Email 格式不正確"); continue; }
    if (role === null) { err("角色只能是「管理者」或「使用者」"); continue; }
    if (seen.has(email)) { err("同一個 Email 在檔案中重複出現"); continue; }
    seen.add(email);
    const ex = byEmail.get(email);
    if (!ex) {
      if (!dryRun) await db.user.create({ data: { name, email, role: role ?? "user", jobFunction: job ?? "" } });
      res.created++;
      continue;
    }
    // 既有使用者：自己不能被降級、不能讓網站沒有管理者
    if (role && role !== "admin" && admins.has(ex.id)) {
      if (ex.id === actorId) { err("不能把自己降為使用者"); continue; }
      if ([...admins].filter((a) => a !== ex.id).length === 0) { err("網站至少要保留一位管理者"); continue; }
    }
    if (!dryRun) await db.user.update({ where: { id: ex.id }, data: { name, ...(role ? { role } : {}), ...(job !== undefined ? { jobFunction: job } : {}) } });
    if (role === "admin") admins.add(ex.id);
    else if (role === "user") admins.delete(ex.id);
    res.updated++;
  }
  return res;
}

/** 管理使用者 API 包裝：只有管理者能用（非管理者回 404）；AdminUserError 轉成對應狀態碼 */
export function withAdminUsers<C>(handler: (user: CurrentUser, req: Request, ctx: C) => Promise<Response>) {
  return withUser<C>(async (user, req, ctx) => {
    await requireAdmin(user);
    try {
      return await handler(user, req, ctx);
    } catch (e) {
      if (e instanceof AdminUserError) return NextResponse.json({ error: e.message }, { status: e.status });
      throw e;
    }
  });
}
