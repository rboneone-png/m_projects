import { NextResponse } from "next/server";
import { readJson, str, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { createTask } from "@/lib/tasks";

export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const projectId = str(body.projectId);
  if (!projectId) return NextResponse.json({ error: "projectId 必填" }, { status: 400 });
  await requireRole(user.id, projectId, "editor");
  return NextResponse.json(await createTask(projectId, { title: str(body.title) }, { userId: user.id, name: user.name }));
});
