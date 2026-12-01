import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { ACCESS_VALUES } from "@/lib/aiQuota";

type Ctx = { params: Promise<{ id: string }> };

// 個別使用者：{ access?: "default"|"allowed"|"blocked", dailyLimit?: 0～10000｜null（null＝依全站預設，0＝不限） }
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  await requireAdmin(user);
  const { id } = await params;
  const body = z
    .object({
      access: z.enum(ACCESS_VALUES),
      dailyLimit: z.number().int("次數要是整數").min(0, "次數不能是負數").max(10_000, "次數最多 10000").nullable(),
    })
    .partial()
    .strict()
    .parse(await readJson(req));
  if (!(await db.user.findUnique({ where: { id }, select: { id: true } }))) throw new PermissionError("找不到使用者", 404);
  const u = await db.user.update({
    where: { id },
    data: {
      ...(body.access !== undefined ? { aiAccess: body.access } : {}),
      ...(body.dailyLimit !== undefined ? { aiDailyLimit: body.dailyLimit } : {}),
    },
    select: { id: true, aiAccess: true, aiDailyLimit: true },
  });
  return NextResponse.json({ id: u.id, access: u.aiAccess, dailyLimit: u.aiDailyLimit });
});
