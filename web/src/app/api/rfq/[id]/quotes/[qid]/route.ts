import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { requireRfqEdit } from "@/lib/rfq";
import { QuoteBody } from "@/lib/rfqSchemas";

type Ctx = { params: Promise<{ id: string; qid: string }> };

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id, qid } = await params;
  const rfq = await requireRfqEdit(user, id);
  const q = rfq.quotes.find((x) => x.id === qid);
  if (!q) throw new PermissionError("找不到這家報價", 404);
  const b = QuoteBody.partial().parse(await readJson(req));
  const scores = b.scores ? JSON.stringify({ ...JSON.parse(q.scores || "{}"), ...b.scores }) : undefined;
  await db.rfqQuote.update({ where: { id: qid }, data: { vendor: b.vendor, price: b.price, currency: b.currency, leadDays: b.leadDays, note: b.note, scores } });
  return NextResponse.json({ ok: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, qid } = await params;
  const rfq = await requireRfqEdit(user, id);
  if (!rfq.quotes.some((x) => x.id === qid)) throw new PermissionError("找不到這家報價", 404);
  await db.$transaction([db.rfqQuote.delete({ where: { id: qid } }), ...(rfq.awardedQuoteId === qid ? [db.rfq.update({ where: { id }, data: { awardedQuoteId: null, status: "open" } })] : [])]);
  return NextResponse.json({ ok: true });
});
