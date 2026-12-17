import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { PERF_ROLES } from "@/lib/perf";

// 績效管理權限：只有全站管理者能看、能設定
export const GET = withUser(async (user) => {
  await requireAdmin(user);
  const [users, rows] = await Promise.all([db.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, role: true } }), db.perfAccess.findMany()]);
  const out = [];
  for (const u of users) out.push({ id: u.id, name: u.name, email: u.email, admin: await isAdmin(u), role: rows.find((r) => r.userId === u.id)?.role ?? "none" });
  return NextResponse.json(out);
});

const Body = z.object({ userId: z.string().min(1), role: z.enum([...PERF_ROLES, "none"]) }).strict();

export const PUT = withUser(async (user, req) => {
  await requireAdmin(user);
  const b = Body.parse(await readJson(req));
  if (!(await db.user.findUnique({ where: { id: b.userId }, select: { id: true } }))) return NextResponse.json({ error: "找不到這位使用者" }, { status: 404 });
  if (b.role === "none") await db.perfAccess.deleteMany({ where: { userId: b.userId } });
  else await db.perfAccess.upsert({ where: { userId: b.userId }, create: { userId: b.userId, role: b.role }, update: { role: b.role } });
  return NextResponse.json({ ok: true });
});
