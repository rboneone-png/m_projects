import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { computeReview, isMgr, parseGrades, requirePerf, reviewScope, sortAndRank } from "@/lib/perf";

// 評核清單：管理者看全部；其他人只有自己定稿的結果＋被指派給自己評的
export const GET = withUser(async (user) => {
  const role = await requirePerf(user, "self");
  const list = await db.perfReview.findMany({ where: reviewScope(user, role), orderBy: [{ period: "desc" }, { createdAt: "desc" }], include: { template: true, scores: true } });
  const ids = [...new Set(list.flatMap((r) => [r.employeeId, r.raterId ?? ""]))];
  const [users, items] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    db.perfItem.findMany({ where: { templateId: { in: [...new Set(list.map((r) => r.templateId))] } }, select: { id: true, templateId: true, dimension: true, weight: true } }),
  ]);
  const rows = list.map((r) => {
      const c = computeReview(items.filter((i) => i.templateId === r.templateId), Object.fromEntries(r.scores.map((s) => [s.itemId, s.score])), parseGrades(r.template.grades));
      return {
        id: r.id, templateId: r.templateId, employeeName: users.find((u) => u.id === r.employeeId)?.name ?? "（已刪除的使用者）", raterName: users.find((u) => u.id === r.raterId)?.name ?? null,
        templateName: r.template.name, level: r.level, period: r.period, status: r.status, total: c.total, grade: c.grade, progress: `${c.scoredCount}/${c.itemCount}`,
        mine: r.employeeId === user.id, assignedToMe: r.raterId === user.id,
      };
    });
  // 同範本、同期間依綜合得分高到低排序；名次只給績效管理者看
  return NextResponse.json(sortAndRank(rows, isMgr(role)));
});

const Body = z
  .object({
    templateId: z.string().min(1), employeeId: z.string().min(1), raterId: z.string().min(1).nullish(),
    level: z.string().trim().max(40).default(""), period: z.string().trim().min(1, "評核期間不能是空的").max(40),
  })
  .strict();

export const POST = withUser(async (user, req) => {
  const role = await requirePerf(user, "manager");
  if (!isMgr(role)) return NextResponse.json({ error: "沒有權限" }, { status: 403 });
  const b = Body.parse(await readJson(req));
  if (!(await db.perfTemplate.findUnique({ where: { id: b.templateId }, select: { id: true } }))) return NextResponse.json({ error: "找不到這個範本" }, { status: 404 });
  const ids = [b.employeeId, ...(b.raterId ? [b.raterId] : [])];
  if ((await db.user.count({ where: { id: { in: ids } } })) !== new Set(ids).size) return NextResponse.json({ error: "找不到所選的使用者" }, { status: 400 });
  if (await db.perfReview.findUnique({ where: { templateId_employeeId_period: { templateId: b.templateId, employeeId: b.employeeId, period: b.period } }, select: { id: true } }))
    return NextResponse.json({ error: "這個人在這個期間已經有一份用同一範本的評核了" }, { status: 409 });
  const r = await db.perfReview.create({ data: { templateId: b.templateId, employeeId: b.employeeId, raterId: b.raterId ?? null, level: b.level, period: b.period, createdById: user.id } });
  return NextResponse.json({ id: r.id }, { status: 201 });
});
