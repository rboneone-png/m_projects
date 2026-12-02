import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";

const feedPath = (token: string | null) => (token ? `/api/calendar/${token}.ics` : null);

// 我的行事曆訂閱網址（沒開就是 null）。只有登入本人看得到
export const GET = withUser(async (user) => {
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { icsToken: true } });
  return NextResponse.json({ path: feedPath(row.icsToken) });
});

// 開啟或重新產生（舊網址立刻失效）
export const POST = withUser(async (user) => {
  const icsToken = randomBytes(32).toString("base64url");
  await db.user.update({ where: { id: user.id }, data: { icsToken } });
  return NextResponse.json({ path: feedPath(icsToken) });
});

// 關閉訂閱：網址立刻失效
export const DELETE = withUser(async (user) => {
  await db.user.update({ where: { id: user.id }, data: { icsToken: null } });
  return NextResponse.json({ path: null });
});
