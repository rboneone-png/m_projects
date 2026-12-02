import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

// 加星號（只影響自己；重複加沒關係）
export const PUT = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  await db.projectStar.upsert({ where: { userId_projectId: { userId: user.id, projectId: id } }, create: { userId: user.id, projectId: id }, update: {} });
  return NextResponse.json({ starred: true });
});

// 取消星號
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  await db.projectStar.deleteMany({ where: { userId: user.id, projectId: id } });
  return NextResponse.json({ starred: false });
});
