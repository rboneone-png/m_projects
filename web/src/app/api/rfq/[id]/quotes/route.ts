import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireRfqEdit } from "@/lib/rfq";
import { QuoteBody } from "@/lib/rfqSchemas";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  const b = QuoteBody.partial({ price: true, currency: true, leadDays: true, note: true, scores: true }).parse(await readJson(req));
  if (rfq.quotes.length >= 50) return NextResponse.json({ error: "供應商最多 50 家" }, { status: 400 });
  const q = await db.rfqQuote.create({ data: { rfqId: rfq.id, vendor: b.vendor, price: b.price ?? null, currency: b.currency ?? "TWD", leadDays: b.leadDays ?? null, note: b.note ?? "", scores: JSON.stringify(b.scores ?? {}) } });
  return NextResponse.json({ id: q.id }, { status: 201 });
});
