import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { deleteFiles } from "@/lib/storage";
import { canEditRfq, checkLink, margin, requireRfq, requireRfqEdit, scoreQuotes } from "@/lib/rfq";
import { RfqFields } from "@/lib/rfqSchemas";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z
  .object({
    ...RfqFields,
    description: z.string().trim().max(2000, "說明最多 2000 字"),
    dueDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式是 YYYY-MM-DD"),
    status: z.enum(["open", "awarded", "closed"]),
    awardedQuoteId: z.string().nullable(),
    projectId: z.string().min(1).nullable(),
    mechProjectId: z.string().min(1).nullable(),
  })
  .partial()
  .strict();

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const rfq = await requireRfq(user, (await params).id);
  const [project, mech] = await Promise.all([
    rfq.projectId ? db.project.findUnique({ where: { id: rfq.projectId }, select: { name: true } }) : null,
    rfq.mechProjectId ? db.mechProject.findUnique({ where: { id: rfq.mechProjectId }, select: { name: true, code: true } }) : null,
  ]);
  return NextResponse.json({
    ...rfq,
    createdAt: rfq.createdAt.toISOString(),
    updatedAt: rfq.updatedAt.toISOString(),
    projectName: project?.name ?? null,
    mechProjectName: mech ? `${mech.code} ${mech.name}` : null,
    margin: margin(rfq.quotePrice, rfq.cost),
    canEdit: await canEditRfq(user, rfq),
    canDelete: rfq.createdById === user.id || (await isAdmin(user)),
    results: scoreQuotes(rfq.criteria, rfq.quotes),
    quotes: rfq.quotes.map((q) => ({ ...q, createdAt: q.createdAt.toISOString() })),
  });
});

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  const b = Patch.parse(await readJson(req));
  const projectId = b.projectId !== undefined ? b.projectId : rfq.projectId;
  const mechProjectId = b.mechProjectId !== undefined ? b.mechProjectId : rfq.mechProjectId;
  if (projectId && mechProjectId) return NextResponse.json({ error: "只能掛在一個專案上" }, { status: 400 });
  if (b.projectId !== undefined || b.mechProjectId !== undefined) await checkLink(user, b.projectId, b.mechProjectId);
  if (b.awardedQuoteId && !rfq.quotes.some((q) => q.id === b.awardedQuoteId)) return NextResponse.json({ error: "找不到這家報價" }, { status: 400 });
  const status = b.status ?? rfq.status;
  const awardedQuoteId = status === "awarded" ? (b.awardedQuoteId !== undefined ? b.awardedQuoteId : rfq.awardedQuoteId) : null;
  if (status === "awarded" && !awardedQuoteId) return NextResponse.json({ error: "決標請先選擇得標的供應商" }, { status: 400 });
  const { code, ...rest } = b;
  if (code !== undefined && code.trim() !== (rfq.code ?? "")) {
    if (!code.trim()) return NextResponse.json({ error: "RFQ編號不能留空" }, { status: 400 });
    if (await db.rfq.findFirst({ where: { code: code.trim(), NOT: { id: rfq.id } }, select: { id: true } })) return NextResponse.json({ error: `RFQ編號 ${code.trim()} 已經有人用了` }, { status: 409 });
  }
  await db.rfq.update({ where: { id: rfq.id }, data: { ...(code !== undefined && code.trim() ? { code: code.trim() } : {}), industry: rest.industry, customer: rest.customer, dept: rest.dept, evaluator: rest.evaluator, sales: rest.sales, startDate: rest.startDate, target: rest.target, annualVolume: rest.annualVolume, quotePrice: rest.quotePrice, cost: rest.cost, title: b.title, description: b.description, dueDate: b.dueDate, status, awardedQuoteId, projectId, mechProjectId } });
  return NextResponse.json({ ok: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  if (rfq.createdById !== user.id && !(await isAdmin(user))) throw new PermissionError("只有建立者或管理者可以刪除", 403);
  const keys = (await db.rfqImage.findMany({ where: { rfqId: rfq.id }, select: { storageKey: true } })).map((i) => i.storageKey);
  const fileKeys = (await db.rfqFile.findMany({ where: { rfqId: rfq.id }, select: { storageKey: true } })).map((i) => i.storageKey);
  await db.rfq.delete({ where: { id: rfq.id } });
  await deleteFiles([...keys, ...fileKeys]);
  return NextResponse.json({ ok: true });
});
