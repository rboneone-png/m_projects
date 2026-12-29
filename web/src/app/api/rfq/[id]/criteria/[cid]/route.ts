import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { requireRfqEdit } from "@/lib/rfq";
import { CriterionBody } from "@/lib/rfqSchemas";

type Ctx = { params: Promise<{ id: string; cid: string }> };

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id, cid } = await params;
  const rfq = await requireRfqEdit(user, id);
  const c = rfq.criteria.find((x) => x.id === cid);
  if (!c) throw new PermissionError("找不到這個評分項目", 404);
  const b = CriterionBody.pick({ name: true, weight: true }).partial().strict().parse(await readJson(req)); // 類型建立後不能改
  await db.rfqCriterion.update({ where: { id: cid }, data: b });
  return NextResponse.json({ ok: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, cid } = await params;
  const rfq = await requireRfqEdit(user, id);
  if (!rfq.criteria.some((x) => x.id === cid)) throw new PermissionError("找不到這個評分項目", 404);
  await db.rfqCriterion.delete({ where: { id: cid } });
  return NextResponse.json({ ok: true });
});
