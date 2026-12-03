import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { addMechLog, ensureMechPeople, getMechProject } from "@/lib/mech/service";
import { GRADES } from "@/lib/mech/gate";

type Ctx = { params: Promise<{ id: string }> };
const date = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式要是 YYYY-MM-DD");

const Patch = z
  .object({
    name: z.string().trim().min(1, "專案名稱不能是空的").max(200, "專案名稱最多 200 字"),
    grade: z.enum(GRADES),
    pm: z.string().trim().max(60),
    owner: z.string().trim().max(60),
    start: date,
    due: date,
    note: z.string().max(2000, "備註最多 2000 字"),
    // 「已完成」要用「完成關卡」才會結案，這裡只能改成其他狀態
    status: z.enum(["進行中", "等待外部", "暫停"]),
  })
  .partial()
  .strict();

export const GET = withMech<Ctx>(async (_user, _req, { params }) => {
  const p = await getMechProject((await params).id);
  return NextResponse.json(p);
});

export const PATCH = withMech<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const before = await getMechProject(id);
  const data = Patch.parse(await readJson(req));
  if (data.status && before.status === "已完成" && data.status !== "進行中") data.status = "進行中";
  const p = await db.mechProject.update({ where: { id }, data });
  await ensureMechPeople([data.pm, data.owner]);
  if (data.status && data.status !== before.status) await addMechLog(id, `狀態 ${before.status} → ${data.status}`, user.name);
  if (data.due !== undefined && data.due !== before.due) await addMechLog(id, `預計完成日 ${before.due || "（無）"} → ${data.due || "（無）"}`, user.name);
  return NextResponse.json({ id: p.id });
});

export const DELETE = withMech<Ctx>(async (_user, _req, { params }) => {
  const { id } = await params;
  await getMechProject(id);
  await db.mechProject.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
