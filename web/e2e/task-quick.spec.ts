import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { addDays, todayLocal } from "../src/lib/dates";

test("任務詳情：截止日快速按鈕（今天／明天）與清除；檢視者看不到按鈕", async ({ page, context }) => {
  const [owner, viewer] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" })]);
  const p = await db.project.create({ data: { name: "快速日期", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "要排日期" } });
  await context.addCookies([{ name: "session", value: (await loginCookie(owner.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t.id}`);
  const today = todayLocal();
  await page.getByTestId("due-presets").getByRole("button", { name: "明天" }).click();
  await expect(page.getByLabel(/截止日/)).toHaveValue(addDays(today, 1));
  await page.getByTestId("due-presets").getByRole("button", { name: "今天" }).click();
  await expect(page.getByLabel(/截止日/)).toHaveValue(today);
  await page.getByTestId("due-presets").getByRole("button", { name: "下週一" }).click();
  // 今天若剛好是週一，要先等值真的換成「下週一」（晚於今天）再檢查星期
  await expect.poll(async () => (await page.getByLabel(/截止日/).inputValue()) > today).toBe(true);
  expect(new Date((await page.getByLabel(/截止日/).inputValue()) + "T00:00:00Z").getUTCDay()).toBe(1);

  await context.clearCookies();
  await context.addCookies([{ name: "session", value: (await loginCookie(viewer.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t.id}`);
  await expect(page.getByTestId("due-presets")).toHaveCount(0);
});

test("任務詳情：複製任務連結", async ({ page, context }) => {
  const u = await createUser({ name: "複製者" });
  const p = await db.project.create({ data: { name: "複製連結", members: { create: { userId: u.id, role: "owner" } } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "分享我" } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t.id}`);
  await page.getByRole("button", { name: "🔗 複製任務連結" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已複製這個任務的連結" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${APP}/projects/${p.id}/tasks/${t.id}`);
});
