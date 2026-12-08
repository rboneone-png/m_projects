import "server-only";
import { db } from "@/lib/db";

/** 使用者參與的所有專案（含已封存）。「所有專案」的整合頁面都以這份清單為範圍。 */
export async function myProjectIds(userId: string): Promise<string[]> {
  const rows = await db.projectMember.findMany({ where: { userId }, select: { projectId: true } });
  return rows.map((r) => r.projectId);
}

/** 整合頁的範圍：?project= 指到自己參與的專案就只看它，否則是全部專案。同時回傳下拉選單用的專案清單。 */
export async function allScope(userId: string, project?: string) {
  const rows = await db.projectMember.findMany({ where: { userId }, select: { project: { select: { id: true, name: true } } } });
  const projects = rows.map((r) => r.project).sort((a, b) => a.name.localeCompare(b.name));
  const picked = projects.find((p) => p.id === project);
  return { ids: picked ? [picked.id] : projects.map((p) => p.id), projects, selected: picked?.id ?? "" };
}
