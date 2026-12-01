import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { readJson, str } from "@/lib/api";

export async function POST(req: Request) {
  const body = await readJson(req);
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  const user = await db.user.findUnique({ where: { email } });
  // 帳號不存在或密碼錯誤回同一個訊息，避免被用來探測帳號
  if (!user || !(await verifyPassword(password, user.passwordHash)))
    return NextResponse.json({ error: "Email 或密碼錯誤" }, { status: 401 });

  await createSession(user.id);
  return NextResponse.json({ id: user.id, name: user.name, email: user.email });
}
