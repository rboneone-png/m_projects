import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string; itemId: string }> };
const Fields = {
  dimension: z.string().trim().min(1, "構面不能是空的").max(60),
  name: z.string().trim().min(1, "項目名稱不能是空的").max(100),
  weight: z.number().min(0, "佔比不能小於 0").max(1, "佔比不能超過 100%"),
  criteria: z.string().trim().max(500), source: z.string().trim().max(500), rater: z.string().trim().max(500),
  std5: z.string().trim().max(500), std3: z.string().trim().max(500), std1: z.string().trim().max(500),
};
const Patch = z.object({ ...Fields, move: z.enum(["up", "down"]) }).partial().strict();

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  await requirePerf(user, "manager");
  const { id, itemId } = await params;
  const cur = await db.perfItem.findFirst({ where: { id: itemId, templateId: id } });
  if (!cur) throw new PermissionError("找不到這個項目", 404);
  const { move, ...data } = Patch.parse(await readJson(req));
  const dimension = data.dimension ?? cur.dimension, name = data.name ?? cur.name;
  if ((data.dimension || data.name) && (await db.perfItem.findFirst({ where: { templateId: id, dimension, name, NOT: { id: itemId } }, select: { id: true } }))) return NextResponse.json({ error: `「${dimension}／${name}」已經有了` }, { status: 409 });
  if (move) {
    // 和上一個／下一個項目交換順序
    const all = await db.perfItem.findMany({ where: { templateId: id }, orderBy: { position: "asc" }, select: { id: true } });
    const i = all.findIndex((x) => x.id === itemId), j = move === "up" ? i - 1 : i + 1;
    if (j >= 0 && j < all.length) {
      const ids = all.map((x) => x.id);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      await db.$transaction(ids.map((x, n) => db.perfItem.update({ where: { id: x }, data: { position: n } })));
    }
  }
  if (Object.keys(data).length) await db.perfItem.update({ where: { id: itemId }, data });
  return NextResponse.json({ ok: true });
});

// 刪除項目：已填的分數一併刪除
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await requirePerf(user, "manager");
  const { id, itemId } = await params;
  await db.perfItem.deleteMany({ where: { id: itemId, templateId: id } });
  return NextResponse.json({ ok: true });
});
