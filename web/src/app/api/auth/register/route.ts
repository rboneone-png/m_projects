import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { readJson, str } from "@/lib/api";
import { clientIp, hit, lockedFor, RULES, waitMessage } from "@/lib/rateLimit";

export async function POST(req: Request) {
  // 同一 IP 註冊次數限制（需設定 TRUSTED_IP_HEADER 才啟用）
  const ip = clientIp(req);
  if (ip) {
    const key = `register:ip:${ip}`;
    const wait = await lockedFor(key);
    if (wait)
      return NextResponse.json({ error: waitMessage(wait) }, { status: 429, headers: { "Retry-After": String(wait) } });
    // 先放行這一次再計數：上限 N 代表允許 N 次，第 N+1 次才擋
    await hit(key, RULES.registerIp);
  }

  const body = await readJson(req);
  const name = str(body.name).slice(0, 100);
  const email = str(body.email).toLowerCase().slice(0, 254);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "請填寫姓名與有效 Email" }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "密碼至少 8 個字元" }, { status: 400 });
  if (password.length > 200) return NextResponse.json({ error: "密碼最多 200 個字元" }, { status: 400 });
  if (await db.user.findUnique({ where: { email } })) return NextResponse.json({ error: "此 Email 已註冊" }, { status: 409 });

  const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  await createSession(user.id);
  return NextResponse.json({ id: user.id, name: user.name, email: user.email });
}
