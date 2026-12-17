import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requirePerf } from "@/lib/perf";
import { DEFAULT_GRADES } from "@/lib/perfDefaults";

export const GET = withUser(async (user) => {
  await requirePerf(user, "manager");
  const list = await db.perfTemplate.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: { items: { select: { weight: true } }, _count: { select: { reviews: true } } } });
  return NextResponse.json(list.map((t) => ({ id: t.id, name: t.name, itemCount: t.items.length, weightSum: t.items.reduce((n, i) => n + i.weight, 0), reviewCount: t._count.reviews })));
});

const Body = z.object({ name: z.string().trim().min(1, "範本名稱不能是空的").max(60, "範本名稱最多 60 字") }).strict();

export const POST = withUser(async (user, req) => {
  await requirePerf(user, "manager");
  const { name } = Body.parse(await readJson(req));
  if (await db.perfTemplate.findUnique({ where: { name }, select: { id: true } })) return NextResponse.json({ error: `「${name}」已經有了` }, { status: 409 });
  const last = await db.perfTemplate.aggregate({ _max: { position: true } });
  const t = await db.perfTemplate.create({ data: { name, position: (last._max.position ?? -1) + 1, grades: JSON.stringify(DEFAULT_GRADES) } });
  return NextResponse.json({ id: t.id }, { status: 201 });
});
