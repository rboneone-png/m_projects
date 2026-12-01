import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";

const SELECT = { id: true, name: true, email: true, emailNotifications: true } as const;

export const GET = withUser(async (user) =>
  NextResponse.json(await db.user.findUniqueOrThrow({ where: { id: user.id }, select: SELECT })),
);

// 修改姓名、Email 通知設定（只改有提供的欄位）
export const PATCH = withUser(async (user, req) => {
  const body = await readJson(req);
  const data: { name?: string; emailNotifications?: boolean } = {};
  if ("name" in body) {
    const name = str(body.name).slice(0, 100);
    if (!name) return NextResponse.json({ error: "姓名不能是空的" }, { status: 400 });
    data.name = name;
  }
  if ("emailNotifications" in body) {
    if (typeof body.emailNotifications !== "boolean")
      return NextResponse.json({ error: "emailNotifications 必須是 true 或 false" }, { status: 400 });
    data.emailNotifications = body.emailNotifications;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "沒有要修改的欄位" }, { status: 400 });
  return NextResponse.json(await db.user.update({ where: { id: user.id }, data, select: SELECT }));
});
