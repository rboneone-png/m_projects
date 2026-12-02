import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { useTemplate } from "@/lib/templates";

type Ctx = { params: Promise<{ id: string; tid: string }> };

// 用範本建立任務
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, tid } = await params;
  await requireRole(user.id, id, "editor");
  const task = await useTemplate(id, tid, { userId: user.id, name: user.name });
  if (!task) return NextResponse.json({ error: "找不到這個範本" }, { status: 404 });
  return NextResponse.json(task, { status: 201 });
});

// 刪除範本
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, tid } = await params;
  await requireRole(user.id, id, "editor");
  const r = await db.taskTemplate.deleteMany({ where: { id: tid, projectId: id } });
  if (r.count === 0) return NextResponse.json({ error: "找不到這個範本" }, { status: 404 });
  return NextResponse.json({ ok: true });
});
