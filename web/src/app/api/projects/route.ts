import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";

// 只列出自己參與的專案
export const GET = withUser(async (user) => {
  const projects = await db.project.findMany({
    where: { members: { some: { userId: user.id } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(projects);
});

// 建立者自動成為 owner
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const name = str(body.name);
  if (!name) return NextResponse.json({ error: "name 必填" }, { status: 400 });
  if (name.length > 100) return NextResponse.json({ error: "專案名稱最多 100 字" }, { status: 400 });
  if (str(body.description).length > 1000) return NextResponse.json({ error: "描述最多 1000 字" }, { status: 400 });
  const industry = str(body.industry);
  if (industry && !(await db.industry.findUnique({ where: { name: industry }, select: { id: true } }))) return NextResponse.json({ error: "沒有這個產業，請從清單選擇" }, { status: 400 });
  const project = await db.project.create({
    data: {
      name,
      industry,
      description: str(body.description),
      members: { create: { userId: user.id, role: "owner" } },
    },
  });
  return NextResponse.json(project);
});
