import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { withMech } from "@/lib/mech/api";

type Ctx = { params: Promise<{ tid: string }> };
const Patch = z
  .object({
    text: z.string().trim().min(1, "檢核項目不能是空的").max(500),
    grp: z.string().trim().max(60),
    dept: z.string().trim().max(30),
    req: z.boolean(),
    grades: z.string().regex(/^[ABC]{1,3}$/, "適用等級只能是 A、B、C"),
  })
  .partial()
  .strict();

// 模板的修改只影響之後新增的案子（既有案子要在案子裡按「同步最新模板」）
export const PATCH = withMech<Ctx>(async (user, req, { params }) => {
  await requireAdmin(user);
  const { tid } = await params;
  if (!(await db.mechTemplate.findUnique({ where: { id: tid }, select: { id: true } }))) throw new PermissionError("找不到這個模板項目", 404);
  await db.mechTemplate.update({ where: { id: tid }, data: Patch.parse(await readJson(req)) });
  return NextResponse.json({ ok: true });
});

export const DELETE = withMech<Ctx>(async (user, _req, { params }) => {
  await requireAdmin(user);
  const { tid } = await params;
  if (!(await db.mechTemplate.findUnique({ where: { id: tid }, select: { id: true } }))) throw new PermissionError("找不到這個模板項目", 404);
  await db.mechTemplate.delete({ where: { id: tid } });
  return NextResponse.json({ ok: true });
});
