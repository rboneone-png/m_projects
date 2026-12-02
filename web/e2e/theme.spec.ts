import { expect, test, type Page } from "@playwright/test";
import { APP, createUser, loginCookie } from "./helpers";

/**
 * 元素某個顏色屬性的亮度（0～255）。瀏覽器回報的顏色可能是 oklch()／lab() 等格式，
 * 所以在頁面裡用 canvas 轉成 rgb 再算，才能不分格式地判斷深色或淺色。
 */
const lum = (page: Page, selector: string, prop: "backgroundColor" | "color") =>
  page.evaluate(
    ([selector, prop]) => {
      const el = document.querySelector(selector)!;
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const g = cv.getContext("2d", { willReadFrequently: true })!;
      g.fillStyle = getComputedStyle(el)[prop as "color"];
      g.fillRect(0, 0, 1, 1);
      const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
      return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    },
    [selector, prop] as const,
  );
const bodyLum = (page: Page) => lum(page, "body", "backgroundColor");
const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));

test("外觀：預設跟隨系統；🌓 按鈕依序切換 淺色 → 深色 → 跟隨系統，選擇會記住", async ({ browser }) => {
  const u = await createUser({ name: "外觀測試" });
  const cookie = (await loginCookie(u.email)).split("=")[1];

  // 系統是淺色
  const light = await browser.newContext({ colorScheme: "light" });
  await light.addCookies([{ name: "session", value: cookie, url: APP }]);
  const p = await light.newPage();
  await p.goto(`${APP}/`);
  expect(await bodyLum(p)).toBeGreaterThan(200);
  expect(await theme(p)).toBeNull();

  const btn = () => p.getByRole("button", { name: /^外觀：/ });
  await expect(btn()).toHaveAttribute("aria-label", "外觀：跟隨系統（點一下切換）");
  await btn().click(); // → 淺色（明確）
  await expect(btn()).toHaveAttribute("aria-label", "外觀：淺色（點一下切換）");
  expect(await bodyLum(p)).toBeGreaterThan(200);
  await btn().click(); // → 深色
  await expect(btn()).toHaveAttribute("aria-label", "外觀：深色（點一下切換）");
  expect(await theme(p)).toBe("dark");
  expect(await bodyLum(p)).toBeLessThan(60); // 就算系統是淺色，手動選深色就是深色

  // 重新整理與換頁後仍是深色（localStorage）
  await p.reload();
  expect(await theme(p)).toBe("dark");
  expect(await bodyLum(p)).toBeLessThan(60);
  await p.goto(`${APP}/my-tasks`);
  expect(await bodyLum(p)).toBeLessThan(60);

  await btn().click(); // → 跟隨系統
  await expect(btn()).toHaveAttribute("aria-label", "外觀：跟隨系統（點一下切換）");
  expect(await theme(p)).toBeNull();
  expect(await p.evaluate(() => localStorage.getItem("theme"))).toBeNull();
  expect(await bodyLum(p)).toBeGreaterThan(200);
  await light.close();

  // 系統是深色、沒有手動選擇 → 自動深色；手動選淺色可以蓋過
  const dark = await browser.newContext({ colorScheme: "dark" });
  await dark.addCookies([{ name: "session", value: cookie, url: APP }]);
  const d = await dark.newPage();
  await d.goto(`${APP}/`);
  expect(await bodyLum(d)).toBeLessThan(60);
  await d.getByRole("button", { name: /^外觀：/ }).click(); // → 淺色
  expect(await bodyLum(d)).toBeGreaterThan(200);
  await dark.close();
});

test("外觀：未登入的頁面也有切換按鈕；深色下文字比背景亮（內文、輸入框）", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(`${APP}/login`);
  await expect(p.getByRole("button", { name: /^外觀：/ })).toBeVisible();
  for (const sel of ["body", "input"]) {
    const [text, back] = [await lum(p, sel, "color"), await lum(p, sel === "input" ? "input" : "body", "backgroundColor")];
    expect(text, sel).toBeGreaterThan(back + 120);
  }
  await ctx.close();
});
