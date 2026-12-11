import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { ATTACHMENT_LIMITS, cleanFilename, sniffImage } from "@/lib/attachments";
import { requireRole } from "@/lib/permissions";
import { deleteFiles, newKey, putFile } from "@/lib/storage";
import { PROJECT_IMAGE_LIMIT } from "@/lib/projectImages";

type Ctx = { params: Promise<{ id: string }> };

// 專案圖片清單（成員都能看）
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  const images = await db.projectImage.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, select: { id: true, filename: true, size: true, createdAt: true } });
  return NextResponse.json(images);
});

// 上傳（或貼上）一張圖片：編輯者以上；multipart，欄位 file；只收 PNG／JPEG／GIF／WebP（依內容判斷）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "請選擇圖片" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "檔案是空的" }, { status: 400 });
  if (file.size > ATTACHMENT_LIMITS.maxBytes) return NextResponse.json({ error: `圖片太大，上限 ${Math.round(ATTACHMENT_LIMITS.maxBytes / 1024 / 1024)} MB` }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffImage(data);
  if (!mimeType) return NextResponse.json({ error: "只能上傳 PNG、JPEG、GIF、WebP 圖片" }, { status: 400 });
  if ((await db.projectImage.count({ where: { projectId: id } })) >= PROJECT_IMAGE_LIMIT) return NextResponse.json({ error: `每個專案最多 ${PROJECT_IMAGE_LIMIT} 張圖片` }, { status: 400 });
  const storageKey = newKey();
  await putFile(storageKey, data);
  try {
    const img = await db.projectImage.create({ data: { projectId: id, filename: cleanFilename(file.name || "貼上的圖片"), mimeType, size: data.length, storageKey } });
    return NextResponse.json({ id: img.id }, { status: 201 });
  } catch (e) {
    await deleteFiles([storageKey]);
    throw e;
  }
});
