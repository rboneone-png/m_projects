import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError, requireTaskRole } from "@/lib/permissions";
import { LIMITS } from "@/lib/tasks";

type Ctx = { params: Promise<{ id: string }> };

/** 取得留言並確認仍是專案成員；看不到任務的人一律當作留言不存在 */
async function load(userId: string, id: string) {
  const c = await db.comment.findUnique({ where: { id } });
  if (!c) throw new PermissionError("找不到留言", 404);
  const role = await requireTaskRole(userId, c.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到留言", 404);
  });
  return { c, role };
}

// 編輯：只能改自己的留言，且仍需編輯權限
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const { c } = await load(user.id, id);
  if (c.authorId !== user.id) throw new PermissionError("只能編輯自己的留言");
  await requireTaskRole(user.id, c.taskId, "editor");
  const { body } = await readJson(req);
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return NextResponse.json({ error: "留言不能是空的" }, { status: 400 });
  if (text.length > LIMITS.comment) return NextResponse.json({ error: `留言最多 ${LIMITS.comment} 字` }, { status: 400 });
  return NextResponse.json(
    await db.comment.update({
      where: { id },
      data: { body: text, editedAt: new Date() },
      include: { author: { select: { id: true, name: true } } },
    }),
  );
});

// 刪除：自己的留言（需編輯權限），或專案擁有者刪任何留言
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  const { c } = await load(user.id, id);
  const task = await db.task.findUniqueOrThrow({ where: { id: c.taskId }, select: { projectId: true } });
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId: task.projectId, userId: user.id } },
  });
  const isOwner = member?.role === "owner";
  const isAuthorEditor = c.authorId === user.id && (member?.role === "editor" || isOwner);
  if (!isOwner && !isAuthorEditor) throw new PermissionError("只能刪除自己的留言");
  await db.comment.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
