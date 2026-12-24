import "server-only";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { canEdit, isRole, PermissionError, type Role } from "@/lib/permissions";

/**
 * 工具的設計存檔（目前只有 O 型環設計）。
 * - projectId 為 null：只有建立者看得到、能改
 * - 有專案：該專案成員都看得到；編輯者以上可以存入（同名覆蓋）；建立者或專案擁有者可以刪除
 */
export const TOOLS = ["oring"] as const;
export type Tool = (typeof TOOLS)[number];
export const isTool = (t: string): t is Tool => (TOOLS as readonly string[]).includes(t);

export const MAX_DATA_CHARS = 20_000;
export const MAX_PER_SCOPE = 500;

export const DesignInput = z
  .object({
    name: z.string().trim().min(1, "設計名稱不能是空的").max(100, "設計名稱最多 100 字"),
    projectId: z.string().min(1).nullable().default(null),
    record: z.record(z.string(), z.unknown()),
  })
  .strict();

const bad = (message: string) => new z.ZodError([{ code: "custom", message, path: [], input: undefined }]);

/** 使用者所有專案的角色（含封存的專案：封存後仍可以看舊存檔） */
async function myRoles(userId: string) {
  const rows = await db.projectMember.findMany({
    where: { userId },
    select: { role: true, project: { select: { id: true, name: true, archivedAt: true } } },
    orderBy: { project: { name: "asc" } },
  });
  return rows.filter((r) => isRole(r.role)).map((r) => ({ ...r.project, role: r.role as Role }));
}

export async function listDesigns(userId: string, tool: Tool) {
  const roles = await myRoles(userId);
  const roleOf = new Map(roles.map((p) => [p.id, p.role]));
  const rows = await db.toolDesign.findMany({
    where: { tool, OR: [{ projectId: null, createdById: userId }, { projectId: { in: roles.map((p) => p.id) } }] },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: 1000,
    select: { id: true, name: true, data: true, projectId: true, createdById: true, updatedAt: true, project: { select: { name: true } }, createdBy: { select: { name: true } } },
  });
  return {
    designs: rows.map((d) => ({
      id: d.id,
      name: d.name,
      record: safeParse(d.data),
      projectId: d.projectId,
      projectName: d.project?.name ?? null,
      authorName: d.createdBy.name,
      updatedAt: d.updatedAt,
      canDelete: d.createdById === userId || (!!d.projectId && roleOf.get(d.projectId) === "owner"),
    })),
    // 可以存入的範圍：使用中（未封存）的專案
    projects: roles.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name, canEdit: canEdit(p.role) })),
  };
}

function safeParse(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** 存入：同一範圍內同名的設計直接覆蓋（個人範圍只覆蓋自己的） */
export async function saveDesign(userId: string, tool: Tool, input: z.infer<typeof DesignInput>) {
  const data = JSON.stringify({ ...input.record, name: input.name });
  if (data.length > MAX_DATA_CHARS) throw bad("設計資料太大");
  const { projectId, name } = input;
  if (projectId) {
    const m = await db.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true, project: { select: { archivedAt: true } } },
    });
    if (!m || !isRole(m.role)) throw new PermissionError("找不到專案", 404);
    if (!canEdit(m.role)) throw new PermissionError("檢視者不能存入專案");
    if (m.project.archivedAt) throw new PermissionError("專案已封存，不能存入");
  }
  const scope = projectId ? { tool, projectId } : { tool, projectId: null, createdById: userId };
  const existing = await db.toolDesign.findFirst({ where: { ...scope, name }, select: { id: true } });
  if (existing) {
    return db.toolDesign.update({ where: { id: existing.id }, data: { data }, select: { id: true } });
  }
  if ((await db.toolDesign.count({ where: scope })) >= MAX_PER_SCOPE) throw bad(`每個範圍最多 ${MAX_PER_SCOPE} 筆設計`);
  return db.toolDesign.create({ data: { tool, name, data, projectId, createdById: userId }, select: { id: true } });
}

/** 刪除：建立者，或專案擁有者；看不到的一律回 404 */
export async function deleteDesign(userId: string, tool: Tool, id: string) {
  const d = await db.toolDesign.findFirst({ where: { id, tool }, select: { id: true, projectId: true, createdById: true } });
  if (!d) throw new PermissionError("找不到設計", 404);
  if (d.createdById !== userId) {
    const role = d.projectId
      ? (await db.projectMember.findUnique({ where: { projectId_userId: { projectId: d.projectId, userId } }, select: { role: true } }))?.role
      : null;
    if (!role) throw new PermissionError("找不到設計", 404);
    if (role !== "owner") throw new PermissionError("只有建立者或專案擁有者可以刪除");
  }
  await db.toolDesign.delete({ where: { id: d.id } });
}
