import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { ATTACHMENT_LIMITS, saveAttachment } from "@/lib/attachments";

type Ctx = { params: Promise<{ id: string }> };

// 上傳附件（multipart/form-data，欄位 file）：專案成員都可以（和留言一樣，包含檢視者）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "viewer");

  // 先看 Content-Length，太大的請求不讀進記憶體（multipart 有額外開銷，多留 64KB）
  const tooBig = () =>
    NextResponse.json({ error: `檔案太大，上限 ${Math.round(ATTACHMENT_LIMITS.maxBytes / 1024 / 1024)} MB` }, { status: 413 });
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > ATTACHMENT_LIMITS.maxBytes + 64 * 1024) return tooBig();

  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    return NextResponse.json({ error: "請用 multipart/form-data 上傳，欄位名稱 file" }, { status: 400 });
  }
  if (!(file instanceof File)) return NextResponse.json({ error: "缺少檔案（欄位名稱 file）" }, { status: 400 });
  if (file.size > ATTACHMENT_LIMITS.maxBytes) return tooBig();

  const a = await saveAttachment(id, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) }, { userId: user.id });
  return NextResponse.json({ id: a.id, filename: a.filename, mimeType: a.mimeType, size: a.size, uploader: a.uploader, createdAt: a.createdAt });
});
