import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { currentSessionId, destroyOtherSessions } from "@/lib/auth";
import { describeUserAgent } from "@/lib/userAgent";

// 我目前登入中的裝置（未過期的 session），最近登入的在前
export const GET = withUser(async (user) => {
  const [rows, current] = await Promise.all([
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, userAgent: true } }),
    currentSessionId(),
  ]);
  return NextResponse.json({ sessions: rows.map((s) => ({ id: s.id, device: describeUserAgent(s.userAgent), createdAt: s.createdAt.toISOString(), current: s.id === current })) });
});

// 登出所有其他裝置（保留目前這個）
export const DELETE = withUser(async (user) => {
  await destroyOtherSessions(user.id);
  return NextResponse.json({ ok: true });
});
