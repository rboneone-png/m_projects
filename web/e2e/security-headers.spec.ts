import { expect, test } from "@playwright/test";
import { APP, adminCookie } from "./helpers";

test("安全標頭：頁面有 CSP、禁止被外站嵌入、nosniff；API 不加頁面 CSP", async () => {
  const page = await fetch(`${APP}/login`);
  const csp = page.headers.get("content-security-policy") ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(page.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  expect(page.headers.get("x-content-type-options")).toBe("nosniff");
  expect(page.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  const api = await fetch(`${APP}/api/health`);
  expect(api.headers.get("x-content-type-options")).toBe("nosniff");
  expect(api.headers.get("content-security-policy")).toBeNull();
});

test("加了 CSP 之後頁面與內建工具頁照常運作（沒有 CSP 違規）", async ({ page, context }) => {
  const cookie = await adminCookie();
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  const bad: string[] = [];
  page.on("console", (m) => { if (/content security policy/i.test(m.text())) bad.push(m.text()); });
  for (const path of ["/", "/all/dashboard", "/rfq", "/tools/oring", "/tools/spring"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  await expect(page.frameLocator("iframe").locator("body")).not.toBeEmpty();
  expect(bad).toEqual([]);
});
