import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { duplicateTask } from "@/lib/duplicate";

type Ctx = { params: Promise<{ id: string }> };

// 複製任務：編輯者以上
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  return NextResponse.json(await duplicateTask(id, user.id));
});
