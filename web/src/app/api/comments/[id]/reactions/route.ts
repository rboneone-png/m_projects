import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { PermissionError, requireTaskRole } from "@/lib/permissions";
import { EMOJIS } from "@/lib/reactions";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ emoji: z.enum(EMOJIS) }).strict();

/** 專案成員（含檢視者）才能回應；看不到任務的人一律當作留言不存在 */
async function load(userId: string, id: string) {
  const c = await db.comment.findUnique({ where: { id }, select: { id: true, taskId: true } });
  if (!c) throw new PermissionError("找不到留言", 404);
  await requireTaskRole(userId, c.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到留言", 404);
  });
  return c;
}

// 加上表情回應（已經有就維持不變）
export const PUT = withUser<Ctx>(async (user, req, { params }) => {
  const c = await load(user.id, (await params).id);
  const { emoji } = Body.parse(await readJson(req));
  await db.commentReaction.upsert({ where: { commentId_userId_emoji: { commentId: c.id, userId: user.id, emoji } }, create: { commentId: c.id, userId: user.id, emoji }, update: {} });
  return NextResponse.json({ ok: true });
});

// 取消自己的表情回應（只影響自己）
export const DELETE = withUser<Ctx>(async (user, req, { params }) => {
  const c = await load(user.id, (await params).id);
  const { emoji } = Body.parse(await readJson(req));
  await db.commentReaction.deleteMany({ where: { commentId: c.id, userId: user.id, emoji } });
  return NextResponse.json({ ok: true });
});
