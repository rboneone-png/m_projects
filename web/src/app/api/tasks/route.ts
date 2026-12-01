import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, str, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";

export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const projectId = str(body.projectId);
  const title = str(body.title);
  if (!projectId || !title) return NextResponse.json({ error: "projectId、title 必填" }, { status: 400 });
  await requireRole(user.id, projectId, "editor");
  return NextResponse.json(await db.task.create({ data: { projectId, title } }));
});
