import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { LIMITS } from "@/lib/tasks";

type Ctx = { params: Promise<{ id: string }> };

// 新增留言：專案成員都可以（包含檢視者）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "viewer");
  const { body } = await readJson(req);
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return NextResponse.json({ error: "留言不能是空的" }, { status: 400 });
  if (text.length > LIMITS.comment) return NextResponse.json({ error: `留言最多 ${LIMITS.comment} 字` }, { status: 400 });
  const comment = await db.comment.create({
    data: { taskId: id, authorId: user.id, body: text },
    include: { author: { select: { id: true, name: true } } },
  });
  return NextResponse.json(comment);
});
