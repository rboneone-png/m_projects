import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";
import { isRole, requireRole } from "@/lib/permissions";
import { notifyMember } from "@/lib/notifications";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  const members = await db.projectMember.findMany({
    where: { projectId: id },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(members.map((m) => ({ ...m.user, role: m.role })));
});

// 新增成員或變更角色（owner 限定）。body: { email, role }
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const body = await readJson(req);
  const email = str(body.email).toLowerCase();
  if (!isRole(body.role)) return NextResponse.json({ error: "role 不正確" }, { status: 400 });

  const target = await db.user.findUnique({ where: { email } });
  if (!target) return NextResponse.json({ error: "找不到此 Email 的使用者，請對方先註冊" }, { status: 404 });
  if (target.id === user.id) return NextResponse.json({ error: "不能變更自己的角色" }, { status: 400 });

  const before = await db.projectMember.findUnique({ where: { projectId_userId: { projectId: id, userId: target.id } } });
  await db.projectMember.upsert({
    where: { projectId_userId: { projectId: id, userId: target.id } },
    create: { projectId: id, userId: target.id, role: body.role },
    update: { role: body.role },
  });
  if (before?.role !== body.role) {
    const project = await db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
    await notifyMember(target.id, project, body.role, { id: user.id, name: user.name }, !before);
  }
  return NextResponse.json({ ok: true });
});

// 移除成員（owner 限定）。body: { userId }
export const DELETE = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const userId = str((await readJson(req)).userId);
  if (userId === user.id) return NextResponse.json({ error: "不能移除自己" }, { status: 400 });
  await db.projectMember.deleteMany({ where: { projectId: id, userId } });
  await db.task.updateMany({ where: { projectId: id, assigneeId: userId }, data: { assigneeId: null } });
  return NextResponse.json({ ok: true });
});
