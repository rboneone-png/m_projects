import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { DEFAULT_CRITERIA, checkLink, rfqScope, scoreQuotes } from "@/lib/rfq";

const Body = z
  .object({
    title: z.string().trim().min(1, "請填寫 RFQ 名稱").max(120, "名稱最多 120 字"),
    description: z.string().trim().max(2000, "說明最多 2000 字").default(""),
    dueDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式是 YYYY-MM-DD").default(""),
    projectId: z.string().min(1).nullish(),
    mechProjectId: z.string().min(1).nullish(),
  })
  .strict();

// 列表：?kind=project（一般專案）｜mech（機構件）｜空白（全部）
export const GET = withUser(async (user, req) => {
  const kind = new URL(req.url).searchParams.get("kind");
  const where = { AND: [await rfqScope(user), kind === "mech" ? { mechProjectId: { not: null } } : kind === "project" ? { mechProjectId: null } : {}] };
  const list = await db.rfq.findMany({ where, orderBy: { createdAt: "desc" }, include: { criteria: true, quotes: true } });
  const [ps, ms] = await Promise.all([
    db.project.findMany({ where: { id: { in: list.map((r) => r.projectId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
    db.mechProject.findMany({ where: { id: { in: list.map((r) => r.mechProjectId).filter((x): x is string => !!x) } }, select: { id: true, name: true, code: true } }),
  ]);
  return NextResponse.json(
    list.map((r) => {
      const scored = scoreQuotes(r.criteria, r.quotes);
      const best = scored.length ? scored.reduce((a, b) => (b.total > a.total ? b : a)) : null;
      const awarded = r.quotes.find((q) => q.id === r.awardedQuoteId);
      return {
        id: r.id, title: r.title, status: r.status, dueDate: r.dueDate, createdAt: r.createdAt.toISOString(),
        projectId: r.projectId, projectName: ps.find((p) => p.id === r.projectId)?.name ?? null,
        mechProjectId: r.mechProjectId, mechProjectName: ms.find((p) => p.id === r.mechProjectId) ? `${ms.find((p) => p.id === r.mechProjectId)!.code} ${ms.find((p) => p.id === r.mechProjectId)!.name}` : null,
        quoteCount: r.quotes.length,
        best: best ? { vendor: r.quotes.find((q) => q.id === best.id)!.vendor, total: best.total } : null,
        awardedVendor: awarded?.vendor ?? null,
      };
    }),
  );
});

export const POST = withUser(async (user, req) => {
  const b = Body.parse(await readJson(req));
  if (b.projectId && b.mechProjectId) return NextResponse.json({ error: "只能掛在一個專案上" }, { status: 400 });
  await checkLink(user, b.projectId, b.mechProjectId);
  const rfq = await db.rfq.create({
    data: {
      title: b.title, description: b.description, dueDate: b.dueDate, projectId: b.projectId ?? null, mechProjectId: b.mechProjectId ?? null, createdById: user.id,
      criteria: { create: DEFAULT_CRITERIA.map((c, i) => ({ ...c, position: i })) },
    },
  });
  return NextResponse.json({ id: rfq.id }, { status: 201 });
});
