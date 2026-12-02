import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { listTemplates, saveTemplate } from "@/lib/templates";

type Ctx = { params: Promise<{ id: string }> };

// 專案的任務範本：成員都看得到
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  return NextResponse.json({ templates: await listTemplates(id) });
});

// 把任務另存為範本（編輯者以上；同名覆蓋）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  return NextResponse.json(await saveTemplate(id, await readJson(req)), { status: 201 });
});
