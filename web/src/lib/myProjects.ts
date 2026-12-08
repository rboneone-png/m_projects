import "server-only";
import { db } from "@/lib/db";

/** 使用者參與的所有專案（含已封存）。「所有專案」的整合頁面都以這份清單為範圍。 */
export async function myProjectIds(userId: string): Promise<string[]> {
  const rows = await db.projectMember.findMany({ where: { userId }, select: { projectId: true } });
  return rows.map((r) => r.projectId);
}
