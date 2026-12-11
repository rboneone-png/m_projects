import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";

// 產業清單：登入的人都能讀（建立專案時要選）；新增、刪除只有管理者
export const GET = withUser(async () => NextResponse.json(await db.industry.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } })));

const Body = z.object({ name: z.string().trim().min(1, "產業名稱不能是空的").max(40, "產業名稱最多 40 字") }).strict();

export const POST = withUser(async (user, req) => {
  await requireAdmin(user);
  const { name } = Body.parse(await readJson(req));
  if (await db.industry.findUnique({ where: { name }, select: { id: true } })) return NextResponse.json({ error: `「${name}」已經在清單裡了` }, { status: 409 });
  const last = await db.industry.aggregate({ _max: { position: true } });
  const row = await db.industry.create({ data: { name, position: (last._max.position ?? -1) + 1 } });
  return NextResponse.json({ id: row.id, name: row.name }, { status: 201 });
});
