import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { countUnread, markRead } from "@/lib/notificationQueries";

// POST /api/notifications/read  body: { ids: string[] } 或 { all: true }
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : undefined;
  if (body.all !== true && !ids?.length) return NextResponse.json({ error: "請提供 ids 或 all: true" }, { status: 400 });
  const updated = await markRead(user.id, { ids, all: body.all === true });
  return NextResponse.json({ updated, unread: await countUnread(user.id) });
});
