import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { TaskInputError } from "@/lib/tasks";
import { withMech } from "@/lib/mech/api";

type Ctx = { params: Promise<{ idx: string }> };
const Patch = z
  .object({
    code: z.string().trim().min(1).max(10),
    name: z.string().trim().min(1, "關卡名稱不能是空的").max(60),
    gate: z.string().trim().max(60),
    goal: z.string().trim().max(500),
    pass: z.string().trim().max(500),
    signers: z.array(z.string().trim().min(1).max(30)).max(12),
    days: z.number().int().min(1).max(3650),
    pre: z.string().regex(/^(\d{1,2})?(,\d{1,2})*$/, "前置關卡格式不對"),
  })
  .partial()
  .strict();

async function stageOr404(idxText: string) {
  const idx = Number(idxText);
  const cur = Number.isInteger(idx) ? await db.mechStage.findUnique({ where: { idx } }) : null;
  if (!cur) throw new PermissionError("找不到這個關卡", 404);
  return cur;
}

export const PATCH = withMech<Ctx>(async (user, req, { params }) => {
  await requireAdmin(user);
  const cur = await stageOr404((await params).idx);
  const { signers, ...rest } = Patch.parse(await readJson(req));
  if (rest.code && (await db.mechStage.findFirst({ where: { code: rest.code, idx: { not: cur.idx } } }))) return NextResponse.json({ error: `代號「${rest.code}」已被其他關卡使用` }, { status: 409 });
  if (rest.pre !== undefined && rest.pre.split(",").filter(Boolean).some((n) => Number(n) === cur.idx)) throw new TaskInputError("關卡不能以自己當前置");
  await db.mechStage.update({ where: { idx: cur.idx }, data: { ...rest, ...(signers ? { signers: JSON.stringify([...new Set(signers)]) } : {}) } });
  return NextResponse.json({ ok: true });
});

// 只能刪除最後一個、而且沒有任何專案或檢核項目使用的關卡（關卡順序牽涉既有專案資料）；它的模板項目會一起刪除
export const DELETE = withMech<Ctx>(async (user, _req, { params }) => {
  await requireAdmin(user);
  const cur = await stageOr404((await params).idx);
  const last = await db.mechStage.findFirst({ orderBy: { idx: "desc" } });
  if (last?.idx !== cur.idx) throw new TaskInputError("只能刪除最後一個關卡");
  const used = (await db.mechProject.count({ where: { stage: cur.idx } })) + (await db.mechCheck.count({ where: { stage: cur.idx } }));
  if (used) throw new TaskInputError("還有專案停在這個關卡，或專案裡已有這個關卡的檢核項目，不能刪除");
  await db.$transaction([db.mechTemplate.deleteMany({ where: { stage: cur.idx } }), db.mechStage.delete({ where: { idx: cur.idx } })]);
  return NextResponse.json({ ok: true });
});
