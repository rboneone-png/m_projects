import "server-only";
import { db } from "@/lib/db";

export const ROLES = ["viewer", "editor", "owner"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { owner: "擁有者", editor: "編輯者", viewer: "檢視者" };

export const isRole = (r: unknown): r is Role => ROLES.includes(r as Role);
const rank = (r: Role) => ROLES.indexOf(r);

export class PermissionError extends Error {
  constructor(
    message: string,
    public status: 401 | 403 | 404 | 429 = 403,
  ) {
    super(message);
  }
}

export async function getRole(userId: string, projectId: string): Promise<Role | null> {
  const m = await db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
  return m && isRole(m.role) ? m.role : null;
}

/** 確認使用者在專案中至少有 min 角色。非成員回 404，不洩漏專案是否存在。 */
export async function requireRole(userId: string, projectId: string, min: Role): Promise<Role> {
  const role = await getRole(userId, projectId);
  if (!role) throw new PermissionError("找不到專案", 404);
  if (rank(role) < rank(min)) throw new PermissionError("權限不足");
  return role;
}

/** 依任務找專案並檢查角色 */
export async function requireTaskRole(userId: string, taskId: string, min: Role) {
  const task = await db.task.findUnique({ where: { id: taskId }, select: { id: true, title: true, projectId: true } });
  if (!task) throw new PermissionError("找不到任務", 404);
  await requireRole(userId, task.projectId, min);
  return task;
}

/** 指派對象必須是該專案成員 */
export async function assertMember(projectId: string, userId: string) {
  if (!(await getRole(userId, projectId))) throw new PermissionError("指派對象不是專案成員", 403);
}

export const canEdit = (role: Role | null) => !!role && rank(role) >= rank("editor");
export const canManage = (role: Role | null) => role === "owner";
