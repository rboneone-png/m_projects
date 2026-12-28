import { expect, test, type Page } from "@playwright/test";
import { createUser, tokenOf, uniqueEmail, waitForMail, openGroups } from "./helpers";

async function signIn(page: Page, email: string, password = "password123") {
  await page.goto("/login");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.click("button:has-text('登入')");
  await page.waitForURL("/");
  await openGroups(page);
}

/** 收集前端錯誤，測試結束時確認沒有 */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => {
    errors.push(`dialog: ${d.message()}`);
    void d.dismiss();
  });
  return errors;
}

test("登入 → 專案頁 → 登出", async ({ page }) => {
  const errors = trackErrors(page);
  const u = await createUser({ role: "owner", name: "UI Owner" });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, u.email);
  await page.click("text=官網改版");
  await expect(page.getByRole("heading", { name: "成員" })).toBeVisible();
  await expect(page.getByRole("button", { name: "加入" })).toBeVisible(); // owner 可管理成員
  await page.click("text=登出");
  await expect(page).toHaveURL(/\/login/);
  expect(errors).toEqual([]);
});

test("檢視者看到唯讀提示", async ({ page }) => {
  const u = await createUser({ role: "viewer" });
  await signIn(page, u.email);
  await page.click("text=官網改版");
  await expect(page.getByText("你是檢視者，只能查看。")).toBeVisible();
  await expect(page.getByPlaceholder("新增任務")).toHaveCount(0);
});

test("註冊 → 信中連結設定密碼 → 登入 → 忘記密碼", async ({ page }) => {
  const errors = trackErrors(page);
  const email = uniqueEmail("ui");
  await page.goto("/login");
  await page.click("text=註冊新帳號");
  await page.fill("input[name=name]", "UI 測試");
  await page.fill("input[name=email]", email);
  const t0 = Date.now();
  await page.click("button:has-text('寄出驗證信')");
  await expect(page.getByText("請到信箱收信")).toBeVisible();

  const token = tokenOf(await waitForMail(email, "完成註冊 機構研發平台", t0));
  await page.goto(`/set-password?token=${token}`);
  await page.fill("input[name=password]", "uipassword1");
  await page.fill("input[name=confirm]", "uipassword2");
  await page.click("button:has-text('建立帳號')");
  await expect(page.getByText("兩次輸入的密碼不一致")).toBeVisible();
  await page.fill("input[name=confirm]", "uipassword1");
  await page.click("button:has-text('建立帳號')");
  await page.waitForURL("/");
  await expect(page.locator("header").getByText("UI 測試")).toBeVisible();

  await page.click("text=登出");
  await page.waitForURL(/\/login/);
  await page.click("text=忘記密碼？");
  await page.waitForURL(/\/forgot/);
  await page.fill("input[name=email]", email);
  await page.click("button:has-text('寄出重設連結')");
  await expect(page.getByText("請到信箱收信")).toBeVisible();
  expect(errors).toEqual([]);
});

test("帳號設定：改名、改密碼、申請變更 Email", async ({ page }) => {
  const errors = trackErrors(page);
  const u = await createUser({ name: "設定測試" });
  await signIn(page, u.email);
  await page.locator("header").getByText("設定測試").click();
  await page.waitForURL(/\/settings/);

  await page.getByLabel("姓名").fill("設定測試 改");
  await page.click("button:has-text('儲存')");
  await expect(page.locator("header").getByText("設定測試 改")).toBeVisible();

  const pw = page.locator("form", { has: page.getByRole("button", { name: "更新密碼" }) });
  await pw.locator("input[name=currentPassword]").fill("wrong-password");
  await pw.locator("input[name=newPassword]").fill("newpass123");
  await pw.locator("input[name=confirm]").fill("newpass123");
  await page.click("button:has-text('更新密碼')");
  await expect(page.getByText("目前密碼不正確")).toBeVisible();
  await pw.locator("input[name=currentPassword]").fill(u.password);
  await pw.locator("input[name=newPassword]").fill("newpass123");
  await pw.locator("input[name=confirm]").fill("newpass123");
  await page.click("button:has-text('更新密碼')");
  await expect(page.getByText("密碼已更新")).toBeVisible();

  const em = page.locator("form", { has: page.getByRole("button", { name: "寄出確認信" }) });
  await em.locator("input[name=newEmail]").fill(uniqueEmail("ui-new"));
  await em.locator("input[name=currentPassword]").fill("newpass123");
  await page.click("button:has-text('寄出確認信')");
  await expect(page.getByText("已寄出確認信到新信箱")).toBeVisible();
  expect(errors).toEqual([]);
});
