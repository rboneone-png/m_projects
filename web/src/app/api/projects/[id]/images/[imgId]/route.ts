import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { downloadHeaders } from "@/lib/attachments";
import { PermissionError, requireRole } from "@/lib/permissions";
import { deleteFiles, readStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string; imgId: string }> };

async function load(userId: string, id: string, imgId: string, min: "viewer" | "editor") {
  await requireRole(userId, id, min);
  const img = await db.projectImage.findFirst({ where: { id: imgId, projectId: id } });
  if (!img) throw new PermissionError("找不到圖片", 404);
  return img;
}

// 直接顯示圖片（縮圖與大圖共用）
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, imgId } = await params;
  const img = await load(user.id, id, imgId, "viewer");
  let data: Buffer;
  try {
    data = await readStoredFile(img.storageKey);
  } catch {
    return NextResponse.json({ error: "檔案已遺失" }, { status: 410 });
  }
  return new NextResponse(new Uint8Array(data), { headers: downloadHeaders(img, true) });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, imgId } = await params;
  const img = await load(user.id, id, imgId, "editor");
  await db.projectImage.delete({ where: { id: imgId } });
  await deleteFiles([img.storageKey]);
  return NextResponse.json({ ok: true });
});
