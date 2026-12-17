import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { isMgr, loadReview, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const role = await requirePerf(user, "self");
  return NextResponse.json(await loadReview(user, role, (await params).id));
});

const Patch = z
  .object({
    comment: z.string().trim().max(2000, "評語最多 2000 字"),
    level: z.string().trim().max(40), period: z.string().trim().min(1).max(40),
    raterId: z.string().min(1).nullable(), status: z.enum(["draft", "final"]),
  })
  .partial()
  .strict();

// 評語：能評分的人（被指派的評核人／管理者）可改；職級、期間、評核主管、定稿／重新開放：只有績效管理者
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const role = await requirePerf(user, "self");
  const d = await loadReview(user, role, (await params).id);
  const b = Patch.parse(await readJson(req));
  const mgr = isMgr(role);
  if ((b.level !== undefined || b.period !== undefined || b.raterId !== undefined || b.status !== undefined) && !mgr) throw new PermissionError("只有績效管理者可以改這些", 403);
  if (b.comment !== undefined && !d.canScore) throw new PermissionError("這份評核不能編輯（已定稿或不是你負責的）", 403);
  if (b.raterId && !(await db.user.findUnique({ where: { id: b.raterId }, select: { id: true } }))) return NextResponse.json({ error: "找不到這位評核主管" }, { status: 400 });
  if (b.status === "final" && d.computed.total == null) return NextResponse.json({ error: "還有項目沒評分，不能定稿" }, { status: 400 });
  if (b.period && b.period !== d.period && (await db.perfReview.findFirst({ where: { templateId: d.templateId, employeeId: d.employeeId, period: b.period, NOT: { id: d.id } }, select: { id: true } })))
    return NextResponse.json({ error: "這個人在這個期間已經有一份用同一範本的評核了" }, { status: 409 });
  await db.perfReview.update({ where: { id: d.id }, data: b });
  return NextResponse.json({ ok: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await requirePerf(user, "manager");
  await db.perfReview.deleteMany({ where: { id: (await params).id } });
  return NextResponse.json({ ok: true });
});
