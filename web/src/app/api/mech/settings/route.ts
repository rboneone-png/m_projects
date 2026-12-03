import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { withMech } from "@/lib/mech/api";

const Body = z
  .object({
    yellow: z.number().int().min(0).max(365),
    overload: z.number().int().min(0).max(999),
    chgDays: z.number().int().min(0).max(3650),
    chgCost: z.number().int().min(0).max(1_000_000_000),
    needEv: z.boolean(),
    depts: z.array(z.string().trim().min(1).max(30)).max(50),
  })
  .partial()
  .strict();

// 參數設定：只有全站管理者可以改
export const PUT = withMech(async (user, req) => {
  await requireAdmin(user);
  const b = Body.parse(await readJson(req));
  for (const [key, v] of Object.entries(b)) {
    const value = key === "depts" ? JSON.stringify([...new Set(v as string[])]) : key === "needEv" ? (v ? "1" : "0") : String(v);
    await db.mechSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  return NextResponse.json({ ok: true });
});
