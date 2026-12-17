import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { parseGrades, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  await requirePerf(user, "manager");
  const t = await db.perfTemplate.findUnique({ where: { id: (await params).id }, include: { items: { orderBy: { position: "asc" } }, _count: { select: { reviews: true } } } });
  if (!t) throw new PermissionError("找不到這個範本", 404);
  return NextResponse.json({ id: t.id, name: t.name, grades: parseGrades(t.grades), reviewCount: t._count.reviews, items: t.items });
});

const Patch = z
  .object({
    name: z.string().trim().min(1, "範本名稱不能是空的").max(60),
    grades: z.array(z.object({ min: z.number().min(0).max(100), label: z.string().trim().min(1, "等第名稱不能是空的").max(30) })).min(1, "至少要有一個等第").max(12),
  })
  .partial()
  .strict();

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  await requirePerf(user, "manager");
  const id = (await params).id;
  const b = Patch.parse(await readJson(req));
  if (!(await db.perfTemplate.findUnique({ where: { id }, select: { id: true } }))) throw new PermissionError("找不到這個範本", 404);
  if (b.name && (await db.perfTemplate.findFirst({ where: { name: b.name, NOT: { id } }, select: { id: true } }))) return NextResponse.json({ error: `「${b.name}」已經有了` }, { status: 409 });
  if (b.grades) {
    const mins = b.grades.map((g) => g.min);
    if (new Set(mins).size !== mins.length) return NextResponse.json({ error: "等第的分數下限不能重複" }, { status: 400 });
    if (!mins.includes(0)) return NextResponse.json({ error: "最低的等第下限要是 0 分，否則低分會沒有等第" }, { status: 400 });
  }
  await db.perfTemplate.update({ where: { id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.grades ? { grades: JSON.stringify([...b.grades].sort((x, y) => x.min - y.min)) } : {}) } });
  return NextResponse.json({ ok: true });
});

// 已經有評核用到的範本不能刪（會連分數一起消失）
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await requirePerf(user, "manager");
  const id = (await params).id;
  const n = await db.perfReview.count({ where: { templateId: id } });
  if (n > 0) return NextResponse.json({ error: `已經有 ${n} 份評核用到這個範本，不能刪除（請先刪除那些評核）` }, { status: 409 });
  await db.perfTemplate.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
});
