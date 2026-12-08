import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

test("左側選單的機構件：預設收合、可展開、點分頁換頁並標示目前頁、重新整理後記住展開", async ({ page, context }) => {
  const u = await createUser({ name: "側欄" });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  const side = page.locator("header");
  await expect(side.getByRole("button", { name: "展開機構件選單" })).toBeVisible();
  await expect(side.getByRole("navigation", { name: "機構件選單" })).toHaveCount(0);

  await side.getByRole("button", { name: "展開機構件選單" }).click();
  const nav = side.getByRole("navigation", { name: "機構件選單" });
  await expect(nav.getByRole("link")).toHaveText(["看板", "總覽", "甘特圖", "變更申請", "人力負荷", "匯入匯出", "設定"]);

  await nav.getByRole("link", { name: "變更申請" }).click();
  await expect(page).toHaveURL(/\/mech\/changes$/);
  await expect(nav.getByRole("link", { name: "變更申請" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main").getByRole("navigation", { name: "機構件選單" })).toBeHidden(); // 頁內橫排分頁只給手機

  await page.reload();
  await expect(side.getByRole("button", { name: "收合機構件選單" })).toBeVisible();
  await side.getByRole("button", { name: "收合機構件選單" }).click();
  await expect(side.getByRole("navigation", { name: "機構件選單" })).toHaveCount(0);
});

test("左側選單：M Projects 只是標題，「我的專案」是獨立項目並回到首頁", async ({ page, context }) => {
  const u = await createUser({ name: "側欄首頁" });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/settings");
  const side = page.locator("header");
  await expect(side.getByRole("link", { name: "M Projects" })).toHaveCount(0);
  await side.getByRole("link", { name: "我的專案" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "我的專案" })).toBeVisible();
});

test("左側「我的專案」：預設收合、可展開，專案頁的功能（動態、匯出、設定…）在這裡；專案頁標題旁不再有這些按鈕", async ({ page, context }) => {
  const u = await createUser({ name: "側欄專案" });
  const p = await db.project.create({ data: { name: "側欄測試專案", members: { create: [{ userId: u.id, role: "owner" }] } } });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  const side = page.locator("header");
  await expect(side.getByRole("navigation", { name: "我的專案選單" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "📰 動態" })).toBeHidden();
  await side.getByRole("button", { name: "展開我的專案選單" }).click();
  const nav = side.getByRole("navigation", { name: "我的專案選單" });
  await expect(nav.getByRole("link")).toHaveText(["📋 任務", "📰 動態", "🗓️ 行事曆", "📈 儀表板", "📊 週報", "⬇️ 匯出 CSV", "⬆️ 匯入 CSV", "📝 匯出 Markdown", "💾 備份 JSON", "⚙️ 設定"]);
  await nav.getByRole("link", { name: "📰 動態" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p.id}/activity$`));
  await page.reload();
  await expect(side.getByRole("button", { name: "收合我的專案選單" })).toBeVisible();
  await side.getByRole("button", { name: "收合我的專案選單" }).click();
  await expect(side.getByRole("navigation", { name: "我的專案選單" })).toHaveCount(0);
});
