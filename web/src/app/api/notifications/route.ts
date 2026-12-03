import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { db } from "@/lib/db";
import { countUnread, listNotifications } from "@/lib/notificationQueries";

// GET /api/notifications          → { items, unread }（最近 50 則）
// GET /api/notifications?count=1  → { unread }（給右上角鈴鐺定期查詢）
export const GET = withUser(async (user, req) => {
  if (new URL(req.url).searchParams.get("count")) return NextResponse.json({ unread: await countUnread(user.id) });
  return NextResponse.json(await listNotifications(user.id));
});

// DELETE /api/notifications → 刪除我已讀的通知
export const DELETE = withUser(async (user) => {
  const r = await db.notification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
  return NextResponse.json({ deleted: r.count });
});
