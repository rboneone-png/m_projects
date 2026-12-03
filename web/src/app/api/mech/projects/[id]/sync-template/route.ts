import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { withMech } from "@/lib/mech/api";
import { addMechLog, getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };

// 管理者：把這個案子的檢核項目對齊最新模板。同關卡＋同文字的項目保留（已勾選與證據不變），
// 模板新增的項目補上，模板已刪除的項目移除；自訂項目不動。
export const POST = withMech<Ctx>(async (user, _req, { params }) => {
  await requireAdmin(user);
  const p = await getMechProject((await params).id);
  const tpl = await db.mechTemplate.findMany({ where: { grades: { contains: p.grade } }, orderBy: { order: "asc" } });
  const key = (stage: number, text: string) => `${stage}\u0000${text}`;
  const existing = new Map(p.checks.filter((c) => c.grp !== "自訂").map((c) => [key(c.stage, c.text), c]));
  const wanted = new Set(tpl.map((t) => key(t.stage, t.text)));
  const toRemove = p.checks.filter((c) => c.grp !== "自訂" && !wanted.has(key(c.stage, c.text)));
  const toAdd = tpl.filter((t) => !existing.has(key(t.stage, t.text)));
  await db.$transaction([
    db.mechCheck.deleteMany({ where: { id: { in: toRemove.map((c) => c.id) } } }),
    ...tpl.filter((t) => existing.has(key(t.stage, t.text))).map((t, order) => db.mechCheck.update({ where: { id: existing.get(key(t.stage, t.text))!.id }, data: { grp: t.grp, dept: t.dept, req: t.req, order } })),
    db.mechCheck.createMany({ data: toAdd.map((t, i) => ({ projectId: p.id, stage: t.stage, grp: t.grp, text: t.text, dept: t.dept, req: t.req, order: 100_000 + i })) }),
  ]);
  await addMechLog(p.id, `同步最新模板：新增 ${toAdd.length} 項、移除 ${toRemove.length} 項`, user.name);
  return NextResponse.json({ added: toAdd.length, removed: toRemove.length });
});
