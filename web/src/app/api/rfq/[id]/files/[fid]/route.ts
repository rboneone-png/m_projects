import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { downloadHeaders } from "@/lib/attachments";
import { PermissionError } from "@/lib/permissions";
import { requireRfq, requireRfqEdit } from "@/lib/rfq";
import { deleteFiles, readStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string; fid: string }> };

async function load(user: Parameters<typeof requireRfq>[0], id: string, fid: string, edit = false) {
  await (edit ? requireRfqEdit : requireRfq)(user, id);
  const f = await db.rfqFile.findFirst({ where: { id: fid, rfqId: id } });
  if (!f) throw new PermissionError("找不到檔案", 404);
  return f;
}

// 下載（圖片以外一律當附件下載）
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, fid } = await params;
  const f = await load(user, id, fid);
  let data: Buffer;
  try {
    data = await readStoredFile(f.storageKey);
  } catch {
    return NextResponse.json({ error: "檔案已遺失" }, { status: 410 });
  }
  return new NextResponse(new Uint8Array(data), { headers: downloadHeaders(f, false) });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, fid } = await params;
  const f = await load(user, id, fid, true);
  await db.rfqFile.delete({ where: { id: fid } });
  await deleteFiles([f.storageKey]);
  return NextResponse.json({ ok: true });
});
