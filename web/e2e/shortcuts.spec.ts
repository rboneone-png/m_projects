import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { isTypingTarget, shortcutFor } from "../src/lib/shortcuts";

test("快速鍵對應：單鍵、g 組合、輸入中與修飾鍵不觸發", () => {
  const k = (key: string, mods: object = {}) => ({ key, ...mods });
  expect(shortcutFor(k("/"), false, false)).toBe("search");
  expect(shortcutFor(k("n"), false, false)).toBe("newTask");
  expect(shortcutFor(k("?"), false, false)).toBe("help");
  expect(shortcutFor(k("h"), true, false)).toBe("home");
  expect(shortcutFor(k("m"), true, false)).toBe("myTasks");
  expect(shortcutFor(k("x"), true, false)).toBeNull();
  expect(shortcutFor(k("h"), false, false)).toBeNull(); // 沒按 g 就按 h 不算
  expect(shortcutFor(k("/"), false, true)).toBeNull(); // 在輸入框打字
  expect(shortcutFor(k("n", { ctrlKey: true }), false, false)).toBeNull();
  expect(shortcutFor(k("/", { metaKey: true }), false, false)).toBeNull();
  expect(shortcutFor(k("Escape"), false, true)).toBe("close"); // Esc 隨時可關說明
  expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
  expect(isTypingTarget({ tagName: "textarea" })).toBe(true);
  expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  expect(isTypingTarget({ tagName: "DIV" })).toBe(false);
  expect(isTypingTarget(null)).toBe(false);
});

test("瀏覽器：/ 搜尋、n 聚焦新增任務、g h／g m 跳頁、? 說明；打字時不觸發；未登入沒有快速鍵", async ({ page, browser }) => {
  const u = await createUser({ name: "快手" });
  const p = await db.project.create({ data: { name: "快速鍵專案", members: { create: { userId: u.id, role: "owner" } } } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);

  await page.goto(`/projects/${p.id}`);
  await expect(page.getByPlaceholder("新增任務")).toBeVisible();
  // 快速鍵要等頁面 hydration 完成才生效：沒聚焦就再按一次
  await expect(async () => {
    await page.locator("h1").click();
    await page.keyboard.press("n");
    await expect(page.getByPlaceholder("新增任務")).toBeFocused({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.type("n/?gm"); // 在輸入框裡打這些字元：不能觸發任何快速鍵
  await expect(page.getByPlaceholder("新增任務")).toHaveValue("n/?gm");
  expect(new URL(page.url()).pathname).toBe(`/projects/${p.id}`);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.locator("h1").click(); // 點到非輸入處
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "鍵盤快速鍵" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("搜尋");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press("g");
  await page.keyboard.press("m");
  await page.waitForURL("**/my-tasks");
  await page.keyboard.press("g");
  await page.keyboard.press("h");
  await page.waitForURL(`${APP}/`);
  await page.keyboard.press("/");
  await page.waitForURL("**/search");

  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${APP}/login`);
  await anon.keyboard.press("?");
  await expect(anon.getByRole("dialog")).toHaveCount(0);
});
