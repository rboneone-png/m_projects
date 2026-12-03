import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { TaskInputError } from "@/lib/tasks";
import { withMech } from "@/lib/mech/api";
import { getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const date = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式要是 YYYY-MM-DD");
const Body = z.object({ plan: z.record(z.string().regex(/^\d{1,2}$/), z.object({ s: date, e: date })) }).strict();

// 各關卡的計畫起迄日（整份一起存）
export const PUT = withMech<Ctx>(async (_user, req, { params }) => {
  const { id } = await params;
  await getMechProject(id);
  const { plan } = Body.parse(await readJson(req));
  const clean: Record<string, { s: string; e: string }> = {};
  for (const [k, v] of Object.entries(plan)) {
    if (v.s && v.e && v.e < v.s) throw new TaskInputError("結束日不能早於開始日");
    if (v.s || v.e) clean[k] = v;
  }
  await db.mechProject.update({ where: { id }, data: { plan: JSON.stringify(clean) } });
  return NextResponse.json({ ok: true });
});
