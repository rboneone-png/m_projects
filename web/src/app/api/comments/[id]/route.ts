import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError, requireTaskRole } from "@/lib/permissions";
import { LIMITS } from "@/lib/tasks";
import { mentionIds } from "@/lib/mentions";
import { notifyMentions } from "@/lib/notifications";

type Ctx = { params: Promise<{ id: string }> };

/** 取得留言並確認仍是專案成員；看不到任務的人一律當作留言不存在 */
async function load(userId: string, id: string) {
  const c = await db.comment.findUnique({ where: { id } });
  if (!c) throw new PermissionError("找不到留言", 404);
  const task = await requireTaskRole(userId, c.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到留言", 404);
  });
  return { c, task };
}

// 編輯：只能改自己的留言（仍需是專案成員，load 已檢查）
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const { c, task } = await load(user.id, id);
  if (c.authorId !== user.id) throw new PermissionError("只能編輯自己的留言");
  const { body } = await readJson(req);
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return NextResponse.json({ error: "留言不能是空的" }, { status: 400 });
  if (text.length > LIMITS.comment) return NextResponse.json({ error: `留言最多 ${LIMITS.comment} 字` }, { status: 400 });
  const updated = await db.comment.update({
    where: { id },
    data: { body: text, editedAt: new Date() },
    include: { author: { select: { id: true, name: true } } },
  });
  // 只通知這次編輯「新加入」的提及，避免重複通知
  const before = new Set(mentionIds(c.body));
  const added = mentionIds(text).filter((uid) => !before.has(uid));
  if (added.length) await notifyMentions(added, task, text, { id: user.id, name: user.name });
  return NextResponse.json(updated);
});

// 刪除：自己的留言（任何成員），或專案擁有者刪任何留言
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  const { c } = await load(user.id, id);
  const task = await db.task.findUniqueOrThrow({ where: { id: c.taskId }, select: { projectId: true } });
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId: task.projectId, userId: user.id } },
  });
  if (c.authorId !== user.id && member?.role !== "owner") throw new PermissionError("只能刪除自己的留言");
  await db.comment.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
