import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { cleanupDone } from "@/lib/cleanup";

type Ctx = { params: Promise<{ id: string }> };

// 清除已完成超過 N 天的任務：只有擁有者；dryRun: true 只預覽數量。刪除無法復原，建議先備份 JSON
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  return NextResponse.json(await cleanupDone(id, await readJson(req)));
});
