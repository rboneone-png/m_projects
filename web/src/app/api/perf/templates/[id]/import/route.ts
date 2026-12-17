import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { PerfImportError, parseItemsCsv, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ csv: z.string().max(1_000_000), dryRun: z.boolean().default(true), replace: z.boolean().default(false) }).strict();

/**
 * 匯入評核項目 CSV：以「構面＋項目」比對——已有就更新、沒有就新增；
 * replace＝true 時，不在檔案裡的項目會被刪除（已填的分數一併消失）。dryRun 只預覽。
 */
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  await requirePerf(user, "manager");
  const id = (await params).id;
  const b = Body.parse(await readJson(req));
  const t = await db.perfTemplate.findUnique({ where: { id }, include: { items: true } });
  if (!t) throw new PermissionError("找不到這個範本", 404);
  let parsed;
  try {
    parsed = parseItemsCsv(b.csv);
  } catch (e) {
    if (e instanceof PerfImportError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const key = (x: { dimension: string; name: string }) => `${x.dimension}\u0000${x.name}`;
  const have = new Map(t.items.map((i) => [key(i), i]));
  const incoming = new Set(parsed.items.map(key));
  const toAdd = parsed.items.filter((i) => !have.has(key(i)));
  const toUpdate = parsed.items.filter((i) => have.has(key(i)));
  const toDelete = b.replace ? t.items.filter((i) => !incoming.has(key(i))) : [];
  const weightSum = (b.replace ? parsed.items : [...parsed.items, ...t.items.filter((i) => !incoming.has(key(i)))]).reduce((n, i) => n + i.weight, 0);
  const result = { added: toAdd.length, updated: toUpdate.length, deleted: toDelete.length, errors: parsed.errors, weightSum, dryRun: b.dryRun };
  if (b.dryRun) return NextResponse.json(result);
  if (t.items.length - toDelete.length + toAdd.length > 200) return NextResponse.json({ error: "每個範本最多 200 個項目" }, { status: 400 });
  const last = await db.perfItem.aggregate({ where: { templateId: id }, _max: { position: true } });
  let pos = (last._max.position ?? -1) + 1;
  await db.$transaction([
    ...toDelete.map((i) => db.perfItem.delete({ where: { id: i.id } })),
    ...toUpdate.map((i) => db.perfItem.update({ where: { id: have.get(key(i))!.id }, data: i })),
    ...toAdd.map((i) => db.perfItem.create({ data: { ...i, templateId: id, position: pos++ } })),
  ]);
  return NextResponse.json(result);
});
