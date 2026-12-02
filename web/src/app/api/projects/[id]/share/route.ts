import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };
const sharePath = (token: string | null) => (token ? `/share/${token}` : null);

// 目前的分享連結（沒開是 null）：只有擁有者
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const row = await db.shareLink.findUnique({ where: { projectId: id }, select: { token: true } });
  return NextResponse.json({ path: sharePath(row?.token ?? null) });
});

// 開啟或重新產生（舊連結立刻失效）
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const token = randomBytes(32).toString("base64url");
  await db.shareLink.upsert({ where: { projectId: id }, create: { projectId: id, token }, update: { token, createdAt: new Date() } });
  return NextResponse.json({ path: sharePath(token) });
});

// 關閉分享：連結立刻失效
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  await db.shareLink.deleteMany({ where: { projectId: id } });
  return NextResponse.json({ path: null });
});
