import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { addMechLog, getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const Body = z
  .object({
    stage: z.number().int().min(0).max(50),
    text: z.string().trim().min(1, "項目內容不能是空的").max(500, "項目內容最多 500 字"),
    req: z.boolean().default(false),
  })
  .strict();

// 只加在這個專案的自訂確認項目
export const POST = withMech<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const p = await getMechProject(id);
  const b = Body.parse(await readJson(req));
  const order = p.checks.reduce((m, c) => Math.max(m, c.order), 0) + 1;
  const c = await db.mechCheck.create({ data: { projectId: id, stage: b.stage, grp: "自訂", text: b.text, req: b.req, order } });
  await addMechLog(id, `新增確認項目：${b.text}`, user.name);
  return NextResponse.json({ id: c.id }, { status: 201 });
});
