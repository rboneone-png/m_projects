import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { createLabel, LabelInput, listLabels } from "@/lib/labels";

type Ctx = { params: Promise<{ id: string }> };

// 專案的標籤列表：成員都能看
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  return NextResponse.json({ labels: await listLabels(id) });
});

// 新增標籤 { name, color }：編輯者以上
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  return NextResponse.json(await createLabel(id, LabelInput.parse(await readJson(req))));
});
