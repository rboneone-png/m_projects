import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { BulkInput, bulkUpdate } from "@/lib/bulk";

type Ctx = { params: Promise<{ id: string }> };

// 批次修改或刪除任務（編輯者以上，一次最多 100 個）：
//   { taskIds: [...], patch: { status?, priority?, assigneeId?, dueDate? } }  或  { taskIds: [...], delete: true }
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  const input = BulkInput.parse(await readJson(req));
  return NextResponse.json(await bulkUpdate(id, input, { userId: user.id, name: user.name }));
});
