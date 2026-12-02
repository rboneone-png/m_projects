import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

// 關注任務（專案成員都能關注，含檢視者）
export const PUT = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "viewer");
  await db.taskWatch.upsert({ where: { taskId_userId: { taskId: id, userId: user.id } }, create: { taskId: id, userId: user.id }, update: {} });
  return NextResponse.json({ watching: true });
});

// 取消關注（只影響自己）
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "viewer");
  await db.taskWatch.deleteMany({ where: { taskId: id, userId: user.id } });
  return NextResponse.json({ watching: false });
});
