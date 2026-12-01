import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { getAiDefaults, loadAdminAi, setAiDefaults } from "@/lib/aiQuota";

const LIMIT = z.number().int("次數要是整數").min(0, "次數不能是負數").max(10_000, "次數最多 10000");

export const GET = withUser(async (user) => {
  await requireAdmin(user);
  return NextResponse.json(await loadAdminAi());
});

// 全站預設：{ access?: "allowed"|"blocked", dailyLimit?: 0～10000（0＝不限） }
export const PATCH = withUser(async (user, req) => {
  await requireAdmin(user);
  const patch = z
    .object({ access: z.enum(["allowed", "blocked"]), dailyLimit: LIMIT })
    .partial()
    .strict()
    .parse(await readJson(req));
  await setAiDefaults(patch);
  return NextResponse.json(await getAiDefaults());
});
