import { NextResponse } from "next/server";
import { db, STATUSES } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const { status } = await readJson(req);
  if (!STATUSES.includes(status as (typeof STATUSES)[number]))
    return NextResponse.json({ error: "status 不正確" }, { status: 400 });
  return NextResponse.json(await db.task.update({ where: { id }, data: { status: status as string } }));
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  await db.task.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
