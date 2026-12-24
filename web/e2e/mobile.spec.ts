import { expect, test } from "@playwright/test";
import { APP, adminCookie } from "./helpers";

// 手機寬度（390px）下，主要頁面不可以出現整頁橫向捲動
test("手機版：主要頁面沒有橫向溢出", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true });
  const cookie = await adminCookie();
  await ctx.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  const page = await ctx.newPage();
  const over: string[] = [];
  for (const p of ["/", "/all/dashboard", "/rfq", "/tools", "/perf", "/perf/templates", "/perf/access", "/all/settings", "/my-tasks", "/mech", "/notifications"]) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    const { sw, vw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
    if (sw > vw) over.push(`${p} (${sw}>${vw})`);
  }
  expect(over).toEqual([]);
  await ctx.close();
});
