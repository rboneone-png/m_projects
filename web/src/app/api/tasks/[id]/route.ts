import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { getTaskDetail, TaskPatch, updateTask } from "@/lib/tasks";
import { attachmentKeys } from "@/lib/attachments";
import { deleteFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

// 任務詳情（含留言、活動紀錄）：專案成員都能看
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "viewer");
  return NextResponse.json(await getTaskDetail(id));
});

// 修改任務欄位：title、description、status、priority、assigneeId、dueDate（YYYY-MM-DD）
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const patch = TaskPatch.parse(await readJson(req));
  return NextResponse.json(await updateTask(id, patch, { userId: user.id, name: user.name }));
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const keys = await attachmentKeys({ taskId: id });
  await db.task.delete({ where: { id } });
  await deleteFiles(keys); // 資料刪除成功後再清附件檔案
  return NextResponse.json({ ok: true });
});
