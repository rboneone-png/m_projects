import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

test("專案概述：顯示在標題右側；擁有者可直接編輯；其他人唯讀、沒填時不顯示", async ({ page, context }) => {
  const r = Math.random().toString(36).slice(2, 7);
  const [owner, editor] = await Promise.all([createUser({ name: `主${r}` }), createUser({ name: `編${r}` })]);
  const p = await db.project.create({ data: { name: `概述${r}`, members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  const as = async (u: { email: string }) => {
    await context.clearCookies();
    await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
    await page.goto(`/projects/${p.id}`);
  };
  await page.setViewportSize({ width: 1500, height: 900 });

  // 沒填：編輯者看不到區塊；擁有者看到「填寫」
  await as(editor);
  await expect(page.getByTestId("project-overview")).toHaveCount(0);
  await as(owner);
  const box = page.getByTestId("project-overview");
  await expect(box).toContainText("還沒有專案概述");
  await box.getByRole("button", { name: /填寫/ }).click();
  await box.getByLabel("專案概述內容").fill("**目標**：把產品做好\n\n- 範圍 A");
  await box.getByRole("button", { name: "儲存" }).click();
  await expect(box.locator("strong")).toHaveText("目標");
  expect((await db.project.findUniqueOrThrow({ where: { id: p.id } })).description).toContain("範圍 A");

  // 位置：在標題右側（同一列）
  const title = await page.getByRole("heading", { name: `概述${r}` }).boundingBox();
  const ob = await box.boundingBox();
  expect(ob!.x).toBeGreaterThan(title!.x + title!.width);
  expect(ob!.y).toBeLessThan(title!.y + 120);

  // 編輯者看得到內容，但沒有編輯按鈕
  await as(editor);
  await expect(page.getByTestId("project-overview")).toContainText("把產品做好");
  await expect(page.getByTestId("project-overview").getByRole("button")).toHaveCount(0);
});
