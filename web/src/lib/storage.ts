import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 附件檔案儲存。目前是本機磁碟（UPLOAD_DIR，預設 ./uploads）；
 * 之後要換成 S3 等物件儲存，只要換掉這個檔案的實作。
 * 注意：serverless 平台（例如 Vercel）的磁碟不會保留，正式部署請改用物件儲存。
 *
 * key 一律由 newKey() 隨機產生（只含 hex），不會用到使用者提供的檔名，避免路徑穿越。
 */
const root = () => path.resolve(process.env.UPLOAD_DIR || "uploads");
const KEY_RE = /^[a-f0-9]{2}\/[a-f0-9]{32}$/;

function fileOf(key: string) {
  if (!KEY_RE.test(key)) throw new Error(`不合法的儲存 key：${key}`);
  return path.join(root(), key);
}

export const newKey = () => {
  const id = randomBytes(16).toString("hex");
  return `${id.slice(0, 2)}/${id}`;
};

export async function putFile(key: string, data: Buffer) {
  const f = fileOf(key);
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f, data, { flag: "wx" }); // wx：已存在就失敗，不覆寫
}

export const readStoredFile = (key: string) => readFile(fileOf(key));

/** 刪除檔案；找不到或失敗只記 log（資料庫紀錄才是準） */
export async function deleteFiles(keys: string[]) {
  await Promise.all(
    keys.map((k) =>
      rm(fileOf(k), { force: true }).catch((e) => console.error("[storage] 刪除檔案失敗", k, e)),
    ),
  );
}
