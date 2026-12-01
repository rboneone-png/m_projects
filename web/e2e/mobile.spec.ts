import { expect, test, type Page } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

// 手機寬度（iPhone 14 左右）：不能左右捲動、按鈕文字不換行、任務欄位在標題下方
test.use({ viewport: { width: 390, height: 844 } });

const noHorizontalScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
/** 按鈕只有一行字（高度不超過單行） */
const singleLine = async (page: Page, name: string) => {
  const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
  expect(box.height).toBeLessThan(48);
};

test("手機版：各頁不會左右捲動；長標題、長 Email 不撐破版面；任務欄位在標題下方", async ({ page }) => {
  const [me, other] = await Promise.all([
    createUser({ name: "非常長的使用者名稱用來測試版面" }),
    createUser({ name: "Ann Chen" }),
  ]);
  const p = await db.project.create({
    data: {
      name: "官網改版專案",
      members: { create: [{ userId: me.id, role: "owner" }, { userId: other.id, role: "editor" }] },
    },
  });
  const cookie = await loginCookie(me.email);
  const longTitle = "首頁 Banner 設計與切版（含 RWD、深色模式、動畫效果與無障礙檢查）";
  const t = (await api("POST", "/api/tasks", { cookie, body: { projectId: p.id, title: longTitle } })).body.id as string;
  await api("PATCH", `/api/tasks/${t}`, { cookie, body: { assigneeId: other.id } });
  await page.context().addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);

  for (const url of ["/", `/projects/${p.id}`, `/projects/${p.id}/tasks/${t}`, `/projects/${p.id}/dashboard`, `/projects/${p.id}/reports`, "/my-tasks", "/notifications", "/settings"]) {
    await page.goto(url);
    await noHorizontalScroll(page);
  }

  await page.goto("/");
  await singleLine(page, "建立");
  await page.goto(`/projects/${p.id}`);
  await singleLine(page, "新增");
  await singleLine(page, "移除");

  // 任務詳情：標題完整顯示（會換行），欄位在描述之前
  await page.goto(`/projects/${p.id}/tasks/${t}`);
  const title = page.getByLabel("任務標題");
  await expect(title).toHaveValue(longTitle);
  const tb = (await title.boundingBox())!;
  expect(tb.height).toBeGreaterThan(50); // 換成多行
  const statusY = (await page.getByLabel("狀態").boundingBox())!.y;
  const descY = (await page.getByRole("heading", { name: "描述" }).boundingBox())!.y;
  const activityY = (await page.getByRole("heading", { name: "活動紀錄" }).boundingBox())!.y;
  const commentsY = (await page.getByRole("heading", { name: /^留言/ }).boundingBox())!.y;
  expect(statusY).toBeLessThan(descY);
  expect(commentsY).toBeLessThan(activityY);

  // 標題按 Enter 儲存，不會插入換行
  await title.fill("新標題");
  await title.press("Enter");
  await expect.poll(async () => (await db.task.findUniqueOrThrow({ where: { id: t } })).title).toBe("新標題");
});

test("桌機版：任務詳情維持左右兩欄", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const me = await createUser();
  const p = await db.project.create({ data: { name: "桌機", members: { create: [{ userId: me.id, role: "owner" }] } } });
  const cookie = await loginCookie(me.email);
  const t = (await api("POST", "/api/tasks", { cookie, body: { projectId: p.id, title: "任務" } })).body.id as string;
  await page.context().addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t}`);
  const status = (await page.getByLabel("狀態").boundingBox())!;
  const desc = (await page.getByRole("heading", { name: "描述" }).boundingBox())!;
  expect(status.x).toBeGreaterThan(desc.x + 400); // 欄位在右欄
  expect(Math.abs(status.y - desc.y)).toBeLessThan(150); // 與描述同一高度附近
});
