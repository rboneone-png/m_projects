import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { PermissionError, requireTaskRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

/** 編輯者以上才能釘選；看不到任務的人一律當作留言不存在 */
async function load(userId: string, id: string) {
  const c = await db.comment.findUnique({ where: { id }, select: { id: true, taskId: true } });
  if (!c) throw new PermissionError("找不到留言", 404);
  await requireTaskRole(userId, c.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到留言", 404);
  });
  await requireTaskRole(userId, c.taskId, "editor");
  return c;
}

export const PUT = withUser<Ctx>(async (user, _req, { params }) => {
  const c = await load(user.id, (await params).id);
  await db.comment.update({ where: { id: c.id }, data: { pinnedAt: new Date() } });
  return NextResponse.json({ pinned: true });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const c = await load(user.id, (await params).id);
  await db.comment.update({ where: { id: c.id }, data: { pinnedAt: null } });
  return NextResponse.json({ pinned: false });
});
