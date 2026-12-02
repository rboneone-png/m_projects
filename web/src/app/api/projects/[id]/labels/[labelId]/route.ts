import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { deleteLabel, LabelPatch, updateLabel } from "@/lib/labels";

type Ctx = { params: Promise<{ id: string; labelId: string }> };

// 改名或換顏色：編輯者以上
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id, labelId } = await params;
  await requireRole(user.id, id, "editor");
  return NextResponse.json(await updateLabel(id, labelId, LabelPatch.parse(await readJson(req))));
});

// 刪除標籤（所有任務上的這個標籤一併移除）：編輯者以上
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, labelId } = await params;
  await requireRole(user.id, id, "editor");
  await deleteLabel(id, labelId);
  return NextResponse.json({ ok: true });
});
