import { expect, test } from "@playwright/test";
import { APP, api, createUser, loginCookie } from "./helpers";

test("O型環工具：未登入導向登入頁，假 session 也不行", async () => {
  const r = await api("GET", "/tools/oring/app");
  expect(r.status).toBe(307);
  expect(r.headers.get("location")).toContain("/login");
  const fake = await api("GET", "/tools/oring/app", { cookie: "session=not-a-real-token" });
  expect([302, 303, 307]).toContain(fake.status);
  expect(fake.headers.get("location")).toContain("/login?next=%2Ftools%2Foring");
});

test("O型環工具：任何登入成員都能開啟，不需要是專案成員", async ({ page }) => {
  const u = await createUser({ name: "工具使用者" }); // 沒有加入任何專案
  const cookie = await loginCookie(u.email);
  const r = await fetch(APP + "/tools/oring/app", { headers: { cookie }, redirect: "manual" });
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/html");
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(await r.text()).toContain("O型環設計");

  const [name, value] = cookie.split("=");
  await page.context().addCookies([{ name, value, url: APP }]);
  await page.goto(APP + "/");
  await page.getByRole("link", { name: "工具", exact: true }).click();
  await page.getByRole("link", { name: /O型環設計/ }).click();
  await expect(page).toHaveURL(/\/tools\/oring$/);
  // 工具在 iframe 內正常計算出結果
  const frame = page.frameLocator('iframe[title="O型環設計"]');
  await expect(frame.locator("#verdict")).not.toBeEmpty();
  await expect(frame.locator("#metrics")).toContainText("%");
});
