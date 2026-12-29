import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireRfqEdit } from "@/lib/rfq";
import { CriterionBody } from "@/lib/rfqSchemas";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  const b = CriterionBody.parse(await readJson(req));
  if (rfq.criteria.length >= 20) return NextResponse.json({ error: "評分項目最多 20 個" }, { status: 400 });
  if (b.type !== "manual" && rfq.criteria.some((c) => c.type === b.type)) return NextResponse.json({ error: b.type === "price" ? "已經有價格項目了" : "已經有交期項目了" }, { status: 400 });
  const c = await db.rfqCriterion.create({ data: { rfqId: rfq.id, name: b.name, weight: b.weight, type: b.type, position: rfq.criteria.length } });
  return NextResponse.json({ id: c.id }, { status: 201 });
});
