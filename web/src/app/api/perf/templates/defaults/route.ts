import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requirePerf } from "@/lib/perf";
import { DEFAULT_GRADES, DEFAULT_TEMPLATES } from "@/lib/perfDefaults";

// 載入預設範本（機構研發績效評核表）：名稱已存在的略過，不覆蓋
export const POST = withUser(async (user) => {
  await requirePerf(user, "manager");
  const created: string[] = [];
  const skipped: string[] = [];
  for (const t of DEFAULT_TEMPLATES) {
    if (await db.perfTemplate.findUnique({ where: { name: t.name }, select: { id: true } })) { skipped.push(t.name); continue; }
    const last = await db.perfTemplate.aggregate({ _max: { position: true } });
    await db.perfTemplate.create({
      data: { name: t.name, position: (last._max.position ?? -1) + 1, grades: JSON.stringify(DEFAULT_GRADES), items: { create: t.items.map((i, n) => ({ ...i, weight: i.weight / 100, position: n })) } },
    });
    created.push(t.name);
  }
  return NextResponse.json({ created, skipped });
});
