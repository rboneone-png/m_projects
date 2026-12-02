import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { MUTABLE_TYPES } from "@/lib/notifications";

const Body = z.object({ muted: z.array(z.enum(Object.keys(MUTABLE_TYPES) as [string, ...string[]], "不能靜音這種通知")).max(20) }).strict();

// 我靜音的通知類型
export const GET = withUser(async (user) => {
  const rows = await db.notificationMute.findMany({ where: { userId: user.id }, select: { type: true } });
  return NextResponse.json({ muted: rows.map((r) => r.type).sort() });
});

// 整組取代：muted 是要靜音的類型
export const PUT = withUser(async (user, req) => {
  const { muted } = Body.parse(await readJson(req));
  const types = [...new Set(muted)];
  await db.$transaction([
    db.notificationMute.deleteMany({ where: { userId: user.id } }),
    db.notificationMute.createMany({ data: types.map((type) => ({ userId: user.id, type })) }),
  ]);
  return NextResponse.json({ muted: types.sort() });
});
