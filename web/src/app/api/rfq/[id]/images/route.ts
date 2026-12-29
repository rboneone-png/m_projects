import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { ATTACHMENT_LIMITS, cleanFilename, sniffImage } from "@/lib/attachments";
import { RFQ_IMAGE_LIMIT, requireRfqEdit } from "@/lib/rfq";
import { deleteFiles, newKey, putFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

// 上傳（或貼上）一張圖片：multipart，欄位 file。只收 PNG／JPEG／GIF／WebP（依檔案內容判斷）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "請選擇圖片" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "檔案是空的" }, { status: 400 });
  if (file.size > ATTACHMENT_LIMITS.maxBytes) return NextResponse.json({ error: `圖片太大，上限 ${Math.round(ATTACHMENT_LIMITS.maxBytes / 1024 / 1024)} MB` }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffImage(data);
  if (!mimeType) return NextResponse.json({ error: "只能上傳 PNG、JPEG、GIF、WebP 圖片" }, { status: 400 });
  if ((await db.rfqImage.count({ where: { rfqId: rfq.id } })) >= RFQ_IMAGE_LIMIT) return NextResponse.json({ error: `每張 RFQ 最多 ${RFQ_IMAGE_LIMIT} 張圖片` }, { status: 400 });
  const storageKey = newKey();
  await putFile(storageKey, data);
  try {
    const img = await db.rfqImage.create({ data: { rfqId: rfq.id, filename: cleanFilename(file.name || "貼上的圖片"), mimeType, size: data.length, storageKey } });
    return NextResponse.json({ id: img.id }, { status: 201 });
  } catch (e) {
    await deleteFiles([storageKey]);
    throw e;
  }
});
