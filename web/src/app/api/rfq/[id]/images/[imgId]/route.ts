import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { downloadHeaders } from "@/lib/attachments";
import { PermissionError } from "@/lib/permissions";
import { requireRfq, requireRfqEdit } from "@/lib/rfq";
import { deleteFiles, readStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string; imgId: string }> };

async function load(user: Parameters<typeof requireRfq>[0], id: string, imgId: string, edit = false) {
  await (edit ? requireRfqEdit : requireRfq)(user, id); // 看不到這張 RFQ 的人一律當作圖片不存在
  const img = await db.rfqImage.findFirst({ where: { id: imgId, rfqId: id } });
  if (!img) throw new PermissionError("找不到圖片", 404);
  return img;
}

// 直接顯示圖片（縮圖與大圖共用）
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, imgId } = await params;
  const img = await load(user, id, imgId);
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
  const img = await load(user, id, imgId, true);
  await db.rfqImage.delete({ where: { id: imgId } });
  await deleteFiles([img.storageKey]);
  return NextResponse.json({ ok: true });
});
