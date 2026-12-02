import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { testChannel } from "@/lib/channels";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

type Ctx = { params: Promise<{ id: string }> };

// 傳一則測試訊息（每人每小時 20 次）
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const wait = await allowAttempt(`channel-test:${user.id}`, { max: 20, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `測試太頻繁，${waitMessage(wait)}` }, { status: 429 });
  return NextResponse.json(await testChannel(user.id, (await params).id));
});
