import { expect, test } from "@playwright/test";
import { APP, adminCookie } from "./helpers";

test("安全標頭：頁面有 CSP、禁止被外站嵌入、nosniff；API 不加頁面 CSP", async () => {
  const page = await fetch(`${APP}/login`);
  const csp = page.headers.get("content-security-policy") ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("'wasm-unsafe-eval'"); // 彈簧計算、MecSim 都要編譯 WebAssembly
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

test("CSP 允許編譯 WebAssembly（彈簧計算 3D 模型用），但不開放一般 eval", async ({ page, context }) => {
  const cookie = await adminCookie();
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  const r = await page.evaluate(async () => {
    const out: Record<string, string> = {};
    try {
      // 最小的合法 wasm 模組（空模組）
      await WebAssembly.instantiate(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
      out.wasm = "ok";
    } catch (e) {
      out.wasm = String(e);
    }
    try {
      out.eval = String(new Function("return 1")());
    } catch {
      out.eval = "blocked";
    }
    return out;
  });
  expect(r.wasm).toBe("ok");
  expect(r.eval).toBe("blocked");
});

test("/spring 頁面的 CSP 允許 unsafe-eval（3D 函式庫需要），其他頁面不允許", async () => {
  const sp = await fetch(`${APP}/spring/index.html`, { headers: { cookie: await adminCookie() } });
  expect(sp.headers.get("content-security-policy")).toContain("'unsafe-eval'");
  const other = await fetch(`${APP}/login`);
  expect(other.headers.get("content-security-policy")).not.toContain("'unsafe-eval'");
  const tool = await fetch(`${APP}/tools/spring`, { redirect: "manual" });
  expect(tool.headers.get("content-security-policy") ?? "").not.toContain("'unsafe-eval'");
});
