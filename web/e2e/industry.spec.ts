import { expect, test } from "@playwright/test";
import { APP, adminCookie, api, createUser, db, loginCookie, openGroups } from "./helpers";

const rnd = () => Math.random().toString(36).slice(2, 7);

test("產業清單：管理者新增／刪除，一般人唯讀；建立專案用下拉選擇；不能亂填", async ({ page, context }) => {
  const r = rnd();
  const [admin, user] = [await adminCookie(), await loginCookie((await createUser({ name: `一般${r}` })).email)];
  const [a, b] = [`汽車${r}`, `醫療${r}`];

  // API 權限
  expect((await api("POST", "/api/industries", { cookie: user, body: { name: a } })).status).toBe(404); // 非管理者
  expect((await api("POST", "/api/industries", { cookie: admin, body: { name: a } })).status).toBe(201);
  expect((await api("POST", "/api/industries", { cookie: admin, body: { name: a } })).status).toBe(409); // 重複
  expect((await api("POST", "/api/industries", { cookie: admin, body: { name: "  " } })).status).toBe(400);
  const idB = (await api("POST", "/api/industries", { cookie: admin, body: { name: b } })).body.id as string;
  expect(((await api("GET", "/api/industries", { cookie: user })).body as { name: string }[]).map((x) => x.name)).toEqual(expect.arrayContaining([a, b]));
  // 專案只能選清單內的產業
  expect((await api("POST", "/api/projects", { cookie: user, body: { name: `亂填${r}`, industry: "不存在的產業" } })).status).toBe(400);

  // 畫面：側欄在備份 JSON 之後有「設定」，頁內有產業清單；一般人沒有新增表單
  await context.addCookies([{ name: "session", value: user.split("=")[1], url: APP }]);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await openGroups(page);
  const nav = page.getByRole("navigation", { name: "所有專案的功能" });
  const labels = await nav.locator("a").allInnerTexts();
  expect(labels.findIndex((t) => t.includes("設定"))).toBe(labels.findIndex((t) => t.includes("備份 JSON")) + 1);
  // 建立專案：產業下拉含清單
  const sel = page.getByLabel("產業", { exact: true });
  await expect(sel.locator("option")).toContainText(["產業（不指定）", a, b]);
  await page.getByPlaceholder("新專案名稱").fill(`有產業${r}`);
  await sel.selectOption(a);
  await page.getByRole("button", { name: "建立" }).click();
  const card = page.getByTestId("project-card").filter({ hasText: `有產業${r}` });
  await expect(card.getByTestId("card-industry")).toHaveText(a);
  expect((await db.project.findFirstOrThrow({ where: { name: `有產業${r}` } })).industry).toBe(a);

  await page.goto("/all/settings");
  const box = page.getByTestId("industry-settings");
  await expect(box.locator(`[data-industry="${a}"]`)).toContainText("1 個專案");
  await expect(box.getByLabel("新增產業名稱")).toHaveCount(0);

  // 管理者：新增、刪除；刪除後專案保留原文字
  await context.clearCookies();
  await context.addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  await page.goto("/all/settings");
  await box.getByLabel("新增產業名稱").fill(`電子${r}`);
  await box.getByRole("button", { name: "新增" }).click();
  await expect(box.locator(`[data-industry="電子${r}"]`)).toBeVisible();
  await box.getByRole("button", { name: `刪除產業 ${b}` }).click();
  await expect(box.locator(`[data-industry="${b}"]`)).toHaveCount(0);
  expect((await db.industry.findUnique({ where: { id: idB } }))).toBeNull();
  expect((await db.project.findFirstOrThrow({ where: { name: `有產業${r}` } })).industry).toBe(a);
});
