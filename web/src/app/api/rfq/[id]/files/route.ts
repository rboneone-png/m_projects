import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { ATTACHMENT_LIMITS, cleanFilename, sniffImage } from "@/lib/attachments";
import { RFQ_FILE_LIMIT, requireRfqEdit } from "@/lib/rfq";
import { deleteFiles, newKey, putFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

// 上傳一個檔案（任何格式）：multipart，欄位 file。下載時一律用 octet-stream + attachment，不會在站內被當網頁執行
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const rfq = await requireRfqEdit(user, (await params).id);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "請選擇檔案" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "檔案是空的" }, { status: 400 });
  if (file.size > ATTACHMENT_LIMITS.maxBytes) return NextResponse.json({ error: `檔案太大，上限 ${Math.round(ATTACHMENT_LIMITS.maxBytes / 1024 / 1024)} MB` }, { status: 400 });
  if ((await db.rfqFile.count({ where: { rfqId: rfq.id } })) >= RFQ_FILE_LIMIT) return NextResponse.json({ error: `每張 RFQ 最多 ${RFQ_FILE_LIMIT} 個檔案` }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer());
  const claimed = file.type && file.type.length < 100 ? file.type : "application/octet-stream";
  const mimeType = sniffImage(data) ?? claimed;
  const storageKey = newKey();
  await putFile(storageKey, data);
  try {
    const f = await db.rfqFile.create({ data: { rfqId: rfq.id, filename: cleanFilename(file.name), mimeType, size: data.length, storageKey } });
    return NextResponse.json({ id: f.id }, { status: 201 });
  } catch (e) {
    await deleteFiles([storageKey]);
    throw e;
  }
});
