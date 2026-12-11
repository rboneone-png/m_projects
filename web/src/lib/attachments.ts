import "server-only";
import { db } from "@/lib/db";
import { TaskInputError } from "@/lib/tasks";
import { deleteFiles, newKey, putFile } from "@/lib/storage";

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const ATTACHMENT_LIMITS = {
  /** 單檔上限（MB） */
  maxBytes: Math.round(num(process.env.UPLOAD_MAX_MB, 10) * 1024 * 1024),
  /** 每個任務最多幾個附件 */
  perTask: 50,
  filename: 200,
};

/**
 * 可以在瀏覽器內直接顯示（預覽）的類型：只允許常見點陣圖。
 * SVG、HTML、PDF 等可能夾帶腳本或被當成網頁，一律以下載方式提供。
 */
export const INLINE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** 依檔頭判斷是不是真的圖片（不相信瀏覽器送來的 Content-Type） */
export function sniffImage(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString("latin1"))) return "image/gif";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** 顯示用檔名：去掉路徑、控制字元，限制長度 */
export function cleanFilename(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, ATTACHMENT_LIMITS.filename);
  return cleaned || "未命名檔案";
}

type Actor = { userId: string };

export async function saveAttachment(taskId: string, file: { name: string; type: string; data: Buffer }, actor: Actor) {
  if (file.data.length === 0) throw new TaskInputError("檔案是空的");
  if (file.data.length > ATTACHMENT_LIMITS.maxBytes)
    throw new TaskInputError(`檔案太大，上限 ${Math.round(ATTACHMENT_LIMITS.maxBytes / 1024 / 1024)} MB`);
  const count = await db.attachment.count({ where: { taskId } });
  if (count >= ATTACHMENT_LIMITS.perTask) throw new TaskInputError(`每個任務最多 ${ATTACHMENT_LIMITS.perTask} 個附件`);

  const filename = cleanFilename(file.name);
  // 圖片以實際內容判斷；宣稱是可預覽圖片但內容不符的，當成一般檔案。其他類型只記錄（下載時一律用 octet-stream）
  const claimed = file.type && file.type.length < 100 && !INLINE_TYPES.includes(file.type) ? file.type : "application/octet-stream";
  const mimeType = sniffImage(file.data) ?? claimed;
  const storageKey = newKey();
  await putFile(storageKey, file.data);
  try {
    return await db.$transaction(async (tx) => {
      const a = await tx.attachment.create({
        data: { taskId, uploaderId: actor.userId, filename, mimeType, size: file.data.length, storageKey },
        include: { uploader: { select: { id: true, name: true } } },
      });
      await tx.taskActivity.create({ data: { taskId, actorId: actor.userId, field: "attachment", toValue: `上傳附件「${filename}」` } });
      return a;
    });
  } catch (e) {
    await deleteFiles([storageKey]); // 資料庫寫入失敗就把檔案清掉
    throw e;
  }
}

export async function deleteAttachment(id: string, actor: Actor) {
  const a = await db.attachment.delete({ where: { id } });
  await db.taskActivity.create({ data: { taskId: a.taskId, actorId: actor.userId, field: "attachment", toValue: `刪除附件「${a.filename}」` } });
  await deleteFiles([a.storageKey]);
}

/** 刪除任務／專案前先取出檔案位置，刪除資料後再清檔案（資料庫用 cascade 刪紀錄） */
export async function attachmentKeys(where: { taskId: string | { in: string[] } } | { task: { projectId: string } }) {
  const keys = (await db.attachment.findMany({ where, select: { storageKey: true } })).map((a) => a.storageKey);
  // 刪整個專案時，專案圖片區的檔案也一起清
  if ("task" in where) keys.push(...(await db.projectImage.findMany({ where: { projectId: where.task.projectId }, select: { storageKey: true } })).map((i) => i.storageKey));
  return keys;
}

/** 下載回應標頭：預設一律下載；只有安全的圖片類型可以 inline 顯示 */
export function downloadHeaders(a: { filename: string; mimeType: string; size: number }, inline: boolean) {
  const canInline = inline && INLINE_TYPES.includes(a.mimeType);
  // 舊瀏覽器用的 ASCII 檔名 + RFC 5987 的 UTF-8 檔名
  const ascii = a.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const disposition = `${canInline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`;
  return {
    "Content-Type": canInline ? a.mimeType : "application/octet-stream",
    "Content-Length": String(a.size),
    "Content-Disposition": disposition,
    "X-Content-Type-Options": "nosniff",
    // 就算被當成網頁開啟，也不能執行腳本或存取本站
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    "Cache-Control": "private, max-age=0, must-revalidate",
  };
}
