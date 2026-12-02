import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";

/**
 * 個人存取金鑰（給 MCP 等外部 AI 工具用）。
 * - 格式 `mpk_` + 43 個字元的隨機字串；資料庫只存 SHA-256 雜湊，金鑰只在建立時顯示一次
 * - scope：read 只能讀；write 也能新增／修改（仍受使用者在各專案的角色限制）
 * - 金鑰代表建立者本人：只看得到、改得到他本來就有權限的專案；使用者被刪除時金鑰一併刪除
 */
export const TOKEN_PREFIX = "mpk_";
export const MAX_TOKENS_PER_USER = 10;
export const SCOPES = ["read", "write"] as const;
export type Scope = (typeof SCOPES)[number];

export const TokenInput = z
  .object({
    name: z.string().trim().min(1, "請幫這把金鑰取個名字").max(60, "名稱最多 60 字"),
    scope: z.enum(SCOPES),
  })
  .strict();

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createApiToken(userId: string, input: z.infer<typeof TokenInput>) {
  if ((await db.apiToken.count({ where: { userId } })) >= MAX_TOKENS_PER_USER)
    throw new PermissionError(`每個人最多 ${MAX_TOKENS_PER_USER} 把金鑰，請先撤銷不用的`, 403);
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const row = await db.apiToken.create({
    data: { userId, name: input.name, scope: input.scope, tokenHash: sha256(token), prefix: token.slice(0, TOKEN_PREFIX.length + 4) },
    select: { id: true, name: true, scope: true, prefix: true, createdAt: true, lastUsedAt: true },
  });
  return { token, ...row };
}

export const listApiTokens = (userId: string) =>
  db.apiToken.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, name: true, scope: true, prefix: true, createdAt: true, lastUsedAt: true },
  });

/** 撤銷（只能撤銷自己的；別人的金鑰一律當作不存在） */
export async function revokeApiToken(userId: string, id: string) {
  const { count } = await db.apiToken.deleteMany({ where: { id, userId } });
  if (!count) throw new PermissionError("找不到金鑰", 404);
}

/** 用 `Authorization: Bearer mpk_…` 驗證；成功回傳使用者與權限範圍，失敗回 null */
export async function authenticateBearer(header: string | null) {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  if (!m || !m[1].startsWith(TOKEN_PREFIX) || m[1].length > 200) return null;
  const row = await db.apiToken.findUnique({
    where: { tokenHash: sha256(m[1]) },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!row) return null;
  // 最後使用時間：一分鐘內只更新一次，避免每個請求都寫資料庫
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000)
    await db.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { user: row.user, scope: (row.scope === "write" ? "write" : "read") as Scope, tokenId: row.id };
}
