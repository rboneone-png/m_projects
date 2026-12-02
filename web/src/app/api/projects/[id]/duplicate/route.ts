import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { duplicateProject } from "@/lib/duplicate";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

type Ctx = { params: Promise<{ id: string }> };

// 把專案複製成新專案（當範本用）：只有擁有者能複製；每人每小時 10 次
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const wait = await allowAttempt(`duplicate-project:${user.id}`, { max: 10, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `複製太頻繁，${waitMessage(wait)}` }, { status: 429 });
  return NextResponse.json(await duplicateProject(id, user.id));
});
