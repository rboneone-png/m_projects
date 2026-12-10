import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { checkLink, requireRfq, scoreQuotes } from "@/lib/rfq";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z
  .object({
    title: z.string().trim().min(1, "請填寫 RFQ 名稱").max(120, "名稱最多 120 字"),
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
    canDelete: rfq.createdById === user.id || (await isAdmin(user)),
    results: scoreQuotes(rfq.criteria, rfq.quotes),
    quotes: rfq.quotes.map((q) => ({ ...q, createdAt: q.createdAt.toISOString() })),
  });
});

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfq(user, (await params).id);
  const b = Patch.parse(await readJson(req));
  const projectId = b.projectId !== undefined ? b.projectId : rfq.projectId;
  const mechProjectId = b.mechProjectId !== undefined ? b.mechProjectId : rfq.mechProjectId;
  if (projectId && mechProjectId) return NextResponse.json({ error: "只能掛在一個專案上" }, { status: 400 });
  if (b.projectId !== undefined || b.mechProjectId !== undefined) await checkLink(user, b.projectId, b.mechProjectId);
  if (b.awardedQuoteId && !rfq.quotes.some((q) => q.id === b.awardedQuoteId)) return NextResponse.json({ error: "找不到這家報價" }, { status: 400 });
  const status = b.status ?? rfq.status;
  const awardedQuoteId = status === "awarded" ? (b.awardedQuoteId !== undefined ? b.awardedQuoteId : rfq.awardedQuoteId) : null;
  if (status === "awarded" && !awardedQuoteId) return NextResponse.json({ error: "決標請先選擇得標的供應商" }, { status: 400 });
  await db.rfq.update({ where: { id: rfq.id }, data: { title: b.title, description: b.description, dueDate: b.dueDate, status, awardedQuoteId, projectId, mechProjectId } });
  return NextResponse.json({ ok: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const rfq = await requireRfq(user, (await params).id);
  if (rfq.createdById !== user.id && !(await isAdmin(user))) throw new PermissionError("只有建立者或管理者可以刪除", 403);
  await db.rfq.delete({ where: { id: rfq.id } });
  return NextResponse.json({ ok: true });
});
