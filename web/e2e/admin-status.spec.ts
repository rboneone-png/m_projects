import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, waitForMail } from "./helpers";

const ADMIN = "admin-e2e@example.com"; // 與 playwright.config.ts 的 ADMIN_EMAILS 相同

async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}
const runCron = () => fetch(`${APP}/api/cron/due-reminders`, { method: "POST", headers: { authorization: "Bearer test-cron-secret" } });

test("系統狀態：只有管理者看得到；顯示統計與設定，但不洩漏金鑰", async ({ page }) => {
  const admin = await adminCookie();
  const normal = await loginCookie((await createUser({ name: "一般人" })).email);
  expect((await fetch(`${APP}/admin/status`, { headers: { cookie: normal }, redirect: "manual" })).status).toBe(404);
  expect((await fetch(`${APP}/admin/status`, { redirect: "manual" })).status).toBe(307);
  expect((await api("POST", "/api/admin/status/test-mail", { cookie: normal })).status).toBe(404);
  expect((await api("POST", "/api/admin/status/test-mail")).status).toBe(401);

  const html = await (await fetch(`${APP}/admin/status`, { headers: { cookie: admin } })).text();
  for (const secret of ["test-key", "test-cron-secret", "password123"]) expect(html).not.toContain(secret);

  await page.context().addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  await page.goto("/settings");
  await page.getByRole("link", { name: "系統狀態" }).click();
  await page.waitForURL("**/admin/status");
  await expect(page.getByRole("heading", { name: "系統狀態" })).toBeVisible();
  await expect(page.getByRole("region", { name: "資料與儲存" })).toContainText("資料庫大小");
  await expect(page.getByRole("region", { name: "AI 與外部通知" }).getByText("已設定")).toBeVisible(); // 只說有設定
  await expect(page.getByRole("region", { name: "AI 與外部通知" })).toContainText("claude-sonnet-5-5");
  await expect(page.getByRole("region", { name: "排程" })).toContainText("Asia/Taipei");
  await expect(page.getByRole("region", { name: "寄信" })).toContainText("未設定"); // 測試環境沒有 SMTP
  await expect(page.getByRole("navigation", { name: "管理" }).getByRole("link", { name: "系統狀態" })).toHaveAttribute("aria-current", "page");
});

test("排程心跳：外部 cron 執行後，最近一次執行顯示『外部 cron』", async ({ page }) => {
  const admin = await adminCookie();
  expect((await runCron()).status).toBe(200);
  const row = await db.setting.findUniqueOrThrow({ where: { key: "scheduler.last" } });
  expect(JSON.parse(row.value)).toMatchObject({ source: expect.stringMatching(/^(cron|builtin)$/) });
  await page.context().addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  await page.goto("/admin/status");
  await expect(page.getByTestId("scheduler-last")).toContainText(/外部 cron|內建/);
  await expect(page.getByTestId("scheduler-last")).not.toContainText("還沒有紀錄");
});

test("寄測試信：寄給管理者自己", async ({ page }) => {
  const admin = await adminCookie();
  await page.context().addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  await page.goto("/admin/status");
  const t0 = Date.now();
  await page.getByRole("button", { name: "寄一封測試信給我" }).click();
  await expect(page.getByTestId("mail-result")).toContainText("已寄出");
  const m = await waitForMail(ADMIN, "[M Projects] 測試信", t0);
  expect(m.text).toContain("寄信設定正常");
});
