import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";

/**
 * 機構件專案的可見範圍：
 * - 管理者看得到全部
 * - 其他人只看得到「和自己有關」的專案：自己是 PM、負責人、工作項目負責人（比對姓名），或是自己建立的
 * 看不到的專案一律當作不存在（404），不透露它的存在。
 */
type U = { id: string; name: string; email: string };

export async function mechScope(user: U): Promise<Prisma.MechProjectWhereInput> {
  if (await isAdmin(user)) return {};
  return { OR: [{ pm: user.name }, { owner: user.name }, { createdById: user.id }, { tasks: { some: { owner: user.name } } }] };
}

/** 這個人能不能看到這個專案（專案不存在也回 false） */
export async function canSeeMechProject(user: U, projectId: string): Promise<boolean> {
  const scope = await mechScope(user);
  return !!(await db.mechProject.findFirst({ where: { AND: [{ id: projectId }, scope] }, select: { id: true } }));
}

export async function requireMechProject(user: U, projectId: string) {
  if (!(await canSeeMechProject(user, projectId))) throw new PermissionError("找不到這個專案", 404);
}
