import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { withMech } from "@/lib/mech/api";
import { ensureMechSeeded } from "@/lib/mech/data";

const Body = z.object({ name: z.string().trim().min(1, "請填關卡名稱").max(60) }).strict();

// 在最後新增一個關卡（關卡順序牽涉既有專案的資料，所以只能加在最後）
export const POST = withMech(async (user, req) => {
  await requireAdmin(user);
  await ensureMechSeeded();
  const { name } = Body.parse(await readJson(req));
  const last = await db.mechStage.findFirst({ orderBy: { idx: "desc" } });
  const idx = (last?.idx ?? -1) + 1;
  if (idx > 30) return NextResponse.json({ error: "關卡最多 30 個" }, { status: 400 });
  await db.mechStage.create({ data: { idx, code: `G${idx + 1}`, name } });
  return NextResponse.json({ idx }, { status: 201 });
});
