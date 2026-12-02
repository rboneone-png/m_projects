import "server-only";
import dns from "node:dns/promises";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";
import { appUrl } from "@/lib/mail";
import { checkWebhookUrl, isPrivateIp, kindUrlError } from "@/lib/netGuard";

/**
 * 外部通知管道。站內每一則通知（指派、留言、到期提醒、週報…）都會同時轉發到使用者設定的管道。
 * 安全：Webhook 網址由使用者填，所以只准公開的 https 位址（解析後的 IP 也要檢查）、不跟隨轉址、5 秒逾時。
 * 連續失敗 10 次會自動停用，避免一直打壞掉的網址。
 */
export const KINDS = ["discord", "slack", "line", "generic"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { discord: "Discord", slack: "Slack", line: "LINE", generic: "自訂 Webhook" };
export const MAX_CHANNELS_PER_USER = 5;
export const MAX_FAILS = 10;

const allowPrivate = () => process.env.WEBHOOK_ALLOW_PRIVATE === "1"; // 只有測試會開
const LINE_URL = () => process.env.LINE_PUSH_URL || "https://api.line.me/v2/bot/message/push";

export const ChannelInput = z
  .object({
    kind: z.enum(KINDS),
    name: z.string().trim().min(1, "請取個名字").max(40, "名稱最多 40 字"),
    url: z.string().trim().max(600).optional(),
    token: z.string().trim().max(400).optional(),
    target: z.string().trim().max(100).optional(),
  })
  .strict();
export type ChannelInput = z.infer<typeof ChannelInput>;

/** 驗證並整理輸入；不合格丟 PermissionError(400 不存在，用 ZodError 讓 withUser 回 400) */
export function validateChannel(input: ChannelInput) {
  const bad = (m: string): never => {
    throw new z.ZodError([{ code: "custom", message: m, path: [], input: undefined }]);
  };
  if (input.kind === "line") {
    if (!input.token || input.token.length < 20) bad("請填 LINE 的 Channel access token");
    if (!/^U[0-9a-f]{32}$/.test(input.target ?? "")) bad("LINE userId 格式不正確（U 開頭加 32 個字元）");
    return { url: "", token: input.token!, target: input.target! };
  }
  if (!input.url) return bad("請填 Webhook 網址");
  const c = checkWebhookUrl(input.url, allowPrivate());
  if (!c.ok) return bad(c.error);
  const hint = allowPrivate() ? null : kindUrlError(input.kind, c.url); // 測試模式的接收端在本機，略過固定網域檢查
  if (hint) bad(hint);
  return { url: c.url.toString(), token: input.kind === "generic" ? (input.token ?? null) : null, target: null };
}

/** 連線前再確認網址解析出來的 IP 都是公開位址（擋 DNS 指向內網） */
async function assertPublicHost(url: URL) {
  if (allowPrivate()) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("網址解析到內網位址，已拒絕");
}

export type Payload = { type: string; message: string; link: string; actor: string; at: string };

const withLink = (p: Payload) => {
  let link = p.link;
  try {
    link = appUrl(p.link);
  } catch {
    // 沒設定 APP_URL 時只送站內路徑
  }
  return { text: `[M Projects] ${p.message}`, link };
};

function buildRequest(c: { kind: string; url: string; token: string | null; target: string | null }, p: Payload) {
  const { text, link } = withLink(p);
  const full = `${text}\n${link}`;
  const json = (body: unknown, headers: Record<string, string> = {}) => ({ url: c.url, init: { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) } });
  switch (c.kind) {
    case "discord":
      return json({ content: full.slice(0, 1900), allowed_mentions: { parse: [] } }); // 不讓內容觸發 @everyone
    case "slack":
      return json({ text: full.slice(0, 3000) });
    case "line":
      return json({ to: c.target, messages: [{ type: "text", text: full.slice(0, 4900) }] }, { authorization: `Bearer ${c.token}` });
    default:
      return json({ type: p.type, message: p.message, link, actor: p.actor, createdAt: p.at, text: full }, c.token ? { authorization: `Bearer ${c.token}` } : {});
  }
}

/** 送一則訊息到管道；成功回 null，失敗回原因（不含網址與金鑰） */
export async function sendToChannel(c: { kind: string; url: string; token: string | null; target: string | null }, p: Payload): Promise<string | null> {
  try {
    const { url, init } = buildRequest(c, p);
    const target = c.kind === "line" ? LINE_URL() : url;
    const u = new URL(target);
    if (c.kind !== "line") await assertPublicHost(u);
    const res = await fetch(u, { ...init, redirect: "manual", signal: AbortSignal.timeout(5000) });
    await res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300 ? null : `對方回應 HTTP ${res.status}`;
  } catch (e) {
    return e instanceof Error && e.name === "TimeoutError" ? "連線逾時" : e instanceof Error && /內網/.test(e.message) ? e.message : "連線失敗";
  }
}

async function record(id: string, error: string | null) {
  if (!error) return db.notifyChannel.update({ where: { id }, data: { failCount: 0, lastError: null, lastOkAt: new Date() } });
  const c = await db.notifyChannel.update({ where: { id }, data: { failCount: { increment: 1 }, lastError: error } });
  if (c.failCount >= MAX_FAILS && c.enabled) await db.notifyChannel.update({ where: { id }, data: { enabled: false, lastError: `${error}（連續失敗 ${MAX_FAILS} 次，已自動停用）` } });
}

/** 把通知轉發給這些使用者的所有啟用中管道。失敗只記錄，不影響主要操作。 */
export async function forwardToChannels(userIds: string[], p: Payload) {
  try {
    const channels = await db.notifyChannel.findMany({ where: { userId: { in: userIds }, enabled: true } });
    await Promise.allSettled(channels.map(async (c) => record(c.id, await sendToChannel(c, p))));
  } catch (e) {
    console.error("[channels] 轉發失敗", e);
  }
}

// ---- 管理（只能動自己的） ----
const PUBLIC = { id: true, kind: true, name: true, enabled: true, failCount: true, lastOkAt: true, lastError: true, createdAt: true, url: true } as const;
type Row = { url: string } & Record<string, unknown>;
/** 回給瀏覽器的資料：只顯示網址的網域，不給完整網址與金鑰 */
const publicRow = <T extends Row>({ url, ...r }: T) => {
  let host = "";
  try {
    host = url ? new URL(url).hostname : "api.line.me";
  } catch {}
  return { ...r, host };
};

export const listChannels = async (userId: string) =>
  (await db.notifyChannel.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: PUBLIC })).map(publicRow);

export async function createChannel(userId: string, input: ChannelInput) {
  const data = validateChannel(input);
  if ((await db.notifyChannel.count({ where: { userId } })) >= MAX_CHANNELS_PER_USER)
    throw new PermissionError(`每個人最多 ${MAX_CHANNELS_PER_USER} 個通知管道`, 403);
  return publicRow(await db.notifyChannel.create({ data: { userId, kind: input.kind, name: input.name, ...data }, select: PUBLIC }));
}

async function own(userId: string, id: string) {
  const c = await db.notifyChannel.findFirst({ where: { id, userId } });
  if (!c) throw new PermissionError("找不到通知管道", 404);
  return c;
}

export async function deleteChannel(userId: string, id: string) {
  await own(userId, id);
  await db.notifyChannel.delete({ where: { id } });
}

/** 傳測試訊息。成功會一併重新啟用被自動停用的管道。 */
export async function testChannel(userId: string, id: string) {
  const c = await own(userId, id);
  const error = await sendToChannel(c, { type: "test", message: "這是一則測試通知，收到代表設定成功 🎉", link: "/notifications", actor: "M Projects", at: new Date().toISOString() });
  await record(c.id, error);
  if (!error && !c.enabled) await db.notifyChannel.update({ where: { id }, data: { enabled: true } });
  return { ok: !error, error };
}
