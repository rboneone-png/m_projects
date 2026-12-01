import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { PermissionError, requireTaskRole } from "@/lib/permissions";
import { deleteItem, findItem, ItemPatch, updateItem } from "@/lib/checklist";

type Ctx = { params: Promise<{ id: string }> };

/** 確認對項目所屬任務有編輯權限；不是成員一律當作項目不存在 */
async function authorize(userId: string, id: string) {
  const item = await findItem(id);
  const role = await requireTaskRole(userId, item.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到項目", 404);
  });
  await requireTaskRole(userId, role.id, "editor");
}

// 修改項目：{ text?, done? }
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await authorize(user.id, id);
  return NextResponse.json(await updateItem(id, ItemPatch.parse(await readJson(req)), { userId: user.id }));
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await authorize(user.id, id);
  await deleteItem(id, { userId: user.id });
  return NextResponse.json({ ok: true });
});
