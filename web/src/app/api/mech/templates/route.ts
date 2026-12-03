import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { withMech } from "@/lib/mech/api";
import { ensureMechSeeded } from "@/lib/mech/data";

const Body = z
  .object({
    stage: z.number().int().min(0).max(30),
    text: z.string().trim().min(1, "檢核項目不能是空的").max(500),
    grp: z.string().trim().max(60).default(""),
    dept: z.string().trim().max(30).default(""),
    req: z.boolean().default(true),
    grades: z.string().regex(/^[ABC]{1,3}$/, "適用等級只能是 A、B、C").default("AB"),
  })
  .strict();

export const POST = withMech(async (user, req) => {
  await requireAdmin(user);
  await ensureMechSeeded();
  const b = Body.parse(await readJson(req));
  if (!(await db.mechStage.findUnique({ where: { idx: b.stage } }))) throw new PermissionError("找不到這個關卡", 404);
  const last = await db.mechTemplate.findFirst({ orderBy: { order: "desc" } });
  const t = await db.mechTemplate.create({ data: { ...b, order: (last?.order ?? 0) + 1 } });
  return NextResponse.json({ id: t.id }, { status: 201 });
});
