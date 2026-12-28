/* eslint-disable @typescript-eslint/no-explicit-any -- 測試工具讀取任意 JSON 回應，用 any 讓斷言好寫 */
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

export const APP = "http://localhost:3123";
export const TRUSTED_IP_APP = "http://localhost:3125";
export const SEED_PASSWORD = "password123";

export const db = new PrismaClient();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let seq = 0;
/** 每次呼叫都不同的 Email，讓測試之間互不影響 */
export const uniqueEmail = (prefix = "user") => `${prefix}${Date.now()}${++seq}@example.com`;

/** 直接在資料庫建立使用者（可選擇加入範例專案「官網改版」並指定角色） */
export async function createUser(opts: { role?: "owner" | "editor" | "viewer"; name?: string; password?: string } = {}) {
  const email = uniqueEmail();
  const password = opts.password ?? SEED_PASSWORD;
  const user = await db.user.create({
    data: { email, name: opts.name ?? "測試者", passwordHash: await hashPassword(password) },
  });
  if (opts.role) await db.projectMember.create({ data: { projectId: await seedProjectId(), userId: user.id, role: opts.role } });
  return { ...user, password };
}

/** 全站管理者（與 playwright.config.ts 的 ADMIN_EMAILS 相同）；第一次呼叫時建立 */
export async function adminCookie() {
  const ADMIN = "admin-e2e@example.com";
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}

export async function seedProjectId() {
  return (await db.project.findFirstOrThrow({ where: { name: "官網改版" } })).id;
}

// ---- HTTP ----
type Res = { status: number; body: any; cookie?: string; headers: Headers };

export async function api(
  method: string,
  path: string,
  opts: { body?: unknown; cookie?: string; headers?: Record<string, string>; base?: string } = {},
): Promise<Res> {
  const r = await fetch((opts.base ?? APP) + path, {
    method,
    redirect: "manual",
    headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return {
    status: r.status,
    body: await r.json().catch(() => null),
    cookie: r.headers.get("set-cookie")?.split(";")[0],
    headers: r.headers,
  };
}

export async function login(email: string, password = SEED_PASSWORD, opts: { ip?: string; base?: string } = {}) {
  return api("POST", "/api/auth/login", {
    body: { email, password },
    base: opts.base,
    headers: opts.ip ? { "x-forwarded-for": opts.ip } : undefined,
  });
}

export async function loginCookie(email: string, password = SEED_PASSWORD) {
  const r = await login(email, password);
  if (r.status !== 200 || !r.cookie) throw new Error(`登入失敗：${email} ${r.status}`);
  return r.cookie;
}

// ---- 測試用信箱（MAIL_DEV_OUTBOX） ----
export type Mail = { to: string; subject: string; text: string; at: number };

export function mails(): Mail[] {
  const f = process.env.MAIL_DEV_OUTBOX!;
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
export const mailsTo = (to: string) => mails().filter((m) => m.to === to);

/** 等信件寄出（寄信在背景進行） */
export async function waitForMail(to: string, subject: string, after = 0, timeoutMs = 5000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const m = mailsTo(to).filter((x) => x.subject === subject && x.at >= after).at(-1);
    if (m) return m;
    if (Date.now() > end) throw new Error(`沒收到信：${to}「${subject}」`);
    await sleep(100);
  }
}

export const linkOf = (m: Mail) => m.text.match(/https?:\/\/\S+/)![0];
export const tokenOf = (m: Mail) => new URL(linkOf(m)).searchParams.get("token")!;

// ---- 模擬 Claude API 的請求紀錄 ----
export type MockEntry = { summaryReq?: boolean; [k: string]: any };

export function mockLog(): MockEntry[] {
  const f = process.env.MOCK_LOG!;
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** 首頁的專案依產業分組且預設收合：把所有群組展開 */
export async function openGroups(page: import("@playwright/test").Page) {
  const closed = page.locator('[data-testid="industry-group"]:not([open]) > summary');
  while (await closed.count()) await closed.first().click();
}
