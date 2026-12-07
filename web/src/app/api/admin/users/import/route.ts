import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { importUsers, withAdminUsers } from "@/lib/adminUsers";

// 匯入使用者 CSV：{ csv, dryRun }；dryRun 只預覽、不寫入
export const POST = withAdminUsers(async (user, req) => {
  const { csv, dryRun } = z.object({ csv: z.string().max(1_000_000, "檔案太大"), dryRun: z.boolean().default(false) }).strict().parse(await readJson(req));
  return NextResponse.json(await importUsers(user.id, csv, dryRun));
});
