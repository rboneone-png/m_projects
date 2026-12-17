import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { loadReview, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };
// score＝1～5 的整數；null＝清掉這一項
const Body = z.object({ itemId: z.string().min(1), score: z.number().int("分數要是整數").min(1, "分數是 1～5").max(5, "分數是 1～5").nullable() }).strict();

export const PUT = withUser<Ctx>(async (user, req, { params }) => {
  const role = await requirePerf(user, "self");
  const d = await loadReview(user, role, (await params).id);
  if (!d.canScore) throw new PermissionError("這份評核不能評分（已定稿或不是你負責的）", 403);
  const b = Body.parse(await readJson(req));
  if (!d.items.some((i) => i.id === b.itemId)) return NextResponse.json({ error: "這個項目不在這份評核的範本裡" }, { status: 400 });
  if (b.score == null) await db.perfScore.deleteMany({ where: { reviewId: d.id, itemId: b.itemId } });
  else await db.perfScore.upsert({ where: { reviewId_itemId: { reviewId: d.id, itemId: b.itemId } }, create: { reviewId: d.id, itemId: b.itemId, score: b.score }, update: { score: b.score } });
  await db.perfReview.update({ where: { id: d.id }, data: {} }); // 更新時間
  return NextResponse.json(await loadReview(user, role, d.id));
});
