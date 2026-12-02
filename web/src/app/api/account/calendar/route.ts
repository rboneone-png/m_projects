import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";

const feedPath = (token: string | null) => (token ? `/api/calendar/${token}.ics` : null);

// 我的行事曆訂閱網址（沒開就是 null）。只有登入本人看得到
export const GET = withUser(async (user) => {
  const row = await db.calendarFeed.findUnique({ where: { userId: user.id }, select: { token: true } });
  return NextResponse.json({ path: feedPath(row?.token ?? null) });
});

// 開啟或重新產生（舊網址立刻失效）
export const POST = withUser(async (user) => {
  const token = randomBytes(32).toString("base64url");
  await db.calendarFeed.upsert({ where: { userId: user.id }, create: { userId: user.id, token }, update: { token, createdAt: new Date() } });
  return NextResponse.json({ path: feedPath(token) });
});

// 關閉訂閱：網址立刻失效
export const DELETE = withUser(async (user) => {
  await db.calendarFeed.deleteMany({ where: { userId: user.id } });
  return NextResponse.json({ path: null });
});
