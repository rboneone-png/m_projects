import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { currentSessionId } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

// 登出指定的裝置（只能是自己的；目前這個裝置請用「登出」）
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  if (id === (await currentSessionId())) return NextResponse.json({ error: "這是你目前使用的裝置，請用右上角的「登出」" }, { status: 400 });
  const r = await db.session.deleteMany({ where: { id, userId: user.id } });
  if (r.count === 0) return NextResponse.json({ error: "找不到這個裝置" }, { status: 404 });
  return NextResponse.json({ ok: true });
});
