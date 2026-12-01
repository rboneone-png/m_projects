import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { readJson, str } from "@/lib/api";

export async function POST(req: Request) {
  const body = await readJson(req);
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "請填寫姓名與有效 Email" }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "密碼至少 8 個字元" }, { status: 400 });
  if (await db.user.findUnique({ where: { email } })) return NextResponse.json({ error: "此 Email 已註冊" }, { status: 409 });

  const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  await createSession(user.id);
  return NextResponse.json({ id: user.id, name: user.name, email: user.email });
}
