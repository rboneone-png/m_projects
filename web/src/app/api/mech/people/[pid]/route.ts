import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { withMech } from "@/lib/mech/api";

type Ctx = { params: Promise<{ pid: string }> };
const Patch = z.object({ name: z.string().trim().min(1, "請填姓名").max(60), dept: z.string().trim().max(30) }).partial().strict();

// 改名時，專案的 PM／負責人與工作項目負責人一起改名
export const PATCH = withMech<Ctx>(async (_user, req, { params }) => {
  const { pid } = await params;
  const cur = await db.mechPerson.findUnique({ where: { id: pid } });
  if (!cur) throw new PermissionError("找不到這個人員", 404);
  const b = Patch.parse(await readJson(req));
  if (b.name && b.name !== cur.name) {
    if (await db.mechPerson.findUnique({ where: { name: b.name }, select: { id: true } })) return NextResponse.json({ error: "已經有這個人員" }, { status: 409 });
    await db.$transaction([
      db.mechPerson.update({ where: { id: pid }, data: b }),
      db.mechProject.updateMany({ where: { pm: cur.name }, data: { pm: b.name } }),
      db.mechProject.updateMany({ where: { owner: cur.name }, data: { owner: b.name } }),
      db.mechTask.updateMany({ where: { owner: cur.name }, data: { owner: b.name } }),
    ]);
  } else await db.mechPerson.update({ where: { id: pid }, data: b });
  return NextResponse.json({ ok: true });
});

// 移除人員；?reassign=姓名 可把「未完成案子」的 PM／負責人改派給別人
export const DELETE = withMech<Ctx>(async (_user, req, { params }) => {
  const { pid } = await params;
  const cur = await db.mechPerson.findUnique({ where: { id: pid } });
  if (!cur) throw new PermissionError("找不到這個人員", 404);
  const to = new URL(req.url).searchParams.get("reassign")?.trim();
  if (to) {
    const open = { status: { not: "已完成" } };
    await db.$transaction([
      db.mechProject.updateMany({ where: { pm: cur.name, ...open }, data: { pm: to } }),
      db.mechProject.updateMany({ where: { owner: cur.name, ...open }, data: { owner: to } }),
    ]);
  }
  await db.mechPerson.delete({ where: { id: pid } });
  return NextResponse.json({ ok: true });
});
