import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { getRole, PermissionError, requireTaskRole } from "@/lib/permissions";
import { deleteAttachment, downloadHeaders } from "@/lib/attachments";
import { readStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** 取得附件並確認是專案成員；看不到任務的人一律當作附件不存在 */
async function load(userId: string, id: string) {
  const a = await db.attachment.findUnique({ where: { id } });
  if (!a) throw new PermissionError("找不到附件", 404);
  const task = await requireTaskRole(userId, a.taskId, "viewer").catch(() => {
    throw new PermissionError("找不到附件", 404);
  });
  return { a, task };
}

// 下載；?inline=1 時安全的圖片類型會直接顯示（預覽）
export const GET = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const { a } = await load(user.id, id);
  let data: Buffer;
  try {
    data = await readStoredFile(a.storageKey);
  } catch {
    return NextResponse.json({ error: "檔案已遺失" }, { status: 410 });
  }
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  return new NextResponse(new Uint8Array(data), { headers: downloadHeaders(a, inline) });
});

// 刪除：上傳者本人，或專案擁有者
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  const { a, task } = await load(user.id, id);
  if (a.uploaderId !== user.id && (await getRole(user.id, task.projectId)) !== "owner")
    throw new PermissionError("只能刪除自己上傳的附件");
  await deleteAttachment(id, { userId: user.id });
  return NextResponse.json({ ok: true });
});
