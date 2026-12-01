import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";

export const GET = withUser(async (user) => NextResponse.json(user));

// 修改姓名
export const PATCH = withUser(async (user, req) => {
  const name = str((await readJson(req)).name).slice(0, 100);
  if (!name) return NextResponse.json({ error: "姓名不能是空的" }, { status: 400 });
  const u = await db.user.update({ where: { id: user.id }, data: { name }, select: { id: true, name: true, email: true } });
  return NextResponse.json(u);
});
