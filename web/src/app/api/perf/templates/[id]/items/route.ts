import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { ITEM_LIMIT, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };
const Fields = {
  dimension: z.string().trim().min(1, "構面不能是空的").max(60),
  name: z.string().trim().min(1, "項目名稱不能是空的").max(100),
  weight: z.number().min(0, "佔比不能小於 0").max(1, "佔比不能超過 100%"),
  criteria: z.string().trim().max(500), source: z.string().trim().max(500), rater: z.string().trim().max(500),
  std5: z.string().trim().max(500), std3: z.string().trim().max(500), std1: z.string().trim().max(500),
};
const Body = z.object(Fields).partial({ criteria: true, source: true, rater: true, std5: true, std3: true, std1: true }).strict();

export const POST = withUser<Ctx>(async (user, req, { params }) => {
  await requirePerf(user, "manager");
  const templateId = (await params).id;
  if (!(await db.perfTemplate.findUnique({ where: { id: templateId }, select: { id: true } }))) throw new PermissionError("找不到這個範本", 404);
  const b = Body.parse(await readJson(req));
  if ((await db.perfItem.count({ where: { templateId } })) >= ITEM_LIMIT) return NextResponse.json({ error: `每個範本最多 ${ITEM_LIMIT} 個項目` }, { status: 400 });
  if (await db.perfItem.findFirst({ where: { templateId, dimension: b.dimension, name: b.name }, select: { id: true } })) return NextResponse.json({ error: `「${b.dimension}／${b.name}」已經有了` }, { status: 409 });
  const last = await db.perfItem.aggregate({ where: { templateId }, _max: { position: true } });
  const i = await db.perfItem.create({ data: { templateId, ...b, position: (last._max.position ?? -1) + 1 } });
  return NextResponse.json({ id: i.id }, { status: 201 });
});
