import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { countUnread, listNotifications } from "@/lib/notificationQueries";

// GET /api/notifications          → { items, unread }（最近 50 則）
// GET /api/notifications?count=1  → { unread }（給右上角鈴鐺定期查詢）
export const GET = withUser(async (user, req) => {
  if (new URL(req.url).searchParams.get("count")) return NextResponse.json({ unread: await countUnread(user.id) });
  return NextResponse.json(await listNotifications(user.id));
});
