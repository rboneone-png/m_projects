import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, login, uniqueEmail } from "./helpers";

// scripts/create-link.mjs：在伺服器上產生「建立帳號／重設密碼」連結（第一次建立管理者、管理者忘記密碼時用）
const run = (...args: string[]) => {
  const r = spawnSync("node", ["scripts/create-link.mjs", ...args], {
    env: { ...process.env, APP_URL: APP }, // DATABASE_URL 由 playwright.config.ts 設定成測試資料庫
    encoding: "utf8",
  });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
};
const tokenOf = (link: string) => new URL(link).searchParams.get("token")!;
const complete = (link: string, password: string) => api("POST", "/api/auth/complete", { body: { token: tokenOf(link), password } });

test.describe("create-link.mjs", () => {
  test("沒有帳號：產生建立帳號連結（姓名預設是 Email @ 前面那段）；設定密碼後可登入；連結只能用一次", async () => {
    const email = uniqueEmail("boss").toUpperCase().replace("@EXAMPLE.COM", "@example.com");
    const r = run(email);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(new RegExp(`^${APP}/set-password\\?token=[\\w-]{40,}$`)); // stdout 只有連結
    expect(r.err).toContain("還沒有帳號");
    // 資料庫只存雜湊
    expect(await db.emailToken.count({ where: { tokenHash: tokenOf(r.out) } })).toBe(0);
    const row = await db.emailToken.findFirstOrThrow({ where: { email: email.toLowerCase(), type: "signup", usedAt: null } });
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(71.9 * 3600_000);

    const done = await complete(r.out, "Passw0rd-first-admin");
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ email: email.toLowerCase(), name: email.toLowerCase().split("@")[0] });
    expect((await login(email.toLowerCase(), "Passw0rd-first-admin")).status).toBe(200);
    expect((await complete(r.out, "Another-pass-123")).status).toBe(400);
  });

  test("可以指定姓名；重新執行會讓舊連結失效", async () => {
    const email = uniqueEmail("named");
    const a = run(email, "王小明");
    const b = run(email, "王小明");
    expect((await complete(a.out, "Passw0rd-stale-link")).status).toBe(400);
    expect((await complete(b.out, "Passw0rd-fresh-link")).body.name).toBe("王小明");
  });

  test("已有帳號：產生重設密碼連結（24 小時）；設定後舊密碼失效、其他裝置登出", async () => {
    const u = await createUser({ password: "Old-password-123" });
    const oldSession = (await login(u.email, "Old-password-123")).cookie!;
    const r = run(u.email);
    expect(r.code).toBe(0);
    expect(r.err).toContain("已經有帳號");
    const row = await db.emailToken.findFirstOrThrow({ where: { email: u.email, type: "reset", usedAt: null } });
    expect(row.userId).toBe(u.id);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThan(24.1 * 3600_000);

    expect((await complete(r.out, "New-password-4567")).status).toBe(200);
    expect((await login(u.email, "Old-password-123")).status).toBe(401);
    expect((await login(u.email, "New-password-4567")).status).toBe(200);
    expect((await api("GET", "/api/account", { cookie: oldSession })).status).toBe(401);
  });

  test("Email 格式錯誤、沒設定 APP_URL：失敗並說明原因，不會產生連結", () => {
    const bad = run("not-an-email");
    expect(bad.code).toBe(1);
    expect(bad.out).toBe("");
    expect(bad.err).toContain("請提供有效的 Email");

    const r = spawnSync("node", ["scripts/create-link.mjs", uniqueEmail()], { env: { ...process.env, APP_URL: "" }, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("APP_URL");
  });

  test("全新的資料庫（沒有任何帳號）也能產生建立帳號連結", () => {
    // 用另一個全新的資料庫檔案，確認從零開始的流程（不影響其他測試用的資料庫）
    const file = `${process.cwd()}/e2e/.tmp/fresh.db`;
    rmSync(file, { force: true });
    const env = { ...process.env, DATABASE_URL: `file:${file}`, APP_URL: APP };
    execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], { env, stdio: "ignore" });
    const r = spawnSync("node", ["scripts/create-link.mjs", "owner@example.com"], { env, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toMatch(/\/set-password\?token=/);
  });
});
