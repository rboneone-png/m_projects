import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, loginCookie } from "./helpers";

test("O型環工具：未登入導向登入頁，假 session 也不行", async () => {
  const r = await api("GET", "/tools/oring/app");
  expect(r.status).toBe(307);
  expect(r.headers.get("location")).toContain("/login");
  const fake = await api("GET", "/tools/oring/app", { cookie: "session=not-a-real-token" });
  expect([302, 303, 307]).toContain(fake.status);
  expect(fake.headers.get("location")).toContain("/login?next=%2Ftools%2Foring");
});

test("O型環工具：任何登入成員都能開啟，不需要是專案成員", async ({ page }) => {
  const u = await createUser({ name: "工具使用者" }); // 沒有加入任何專案
  const cookie = await loginCookie(u.email);
  const r = await fetch(APP + "/tools/oring/app", { headers: { cookie }, redirect: "manual" });
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/html");
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(await r.text()).toContain("O型環設計");

  const [name, value] = cookie.split("=");
  await page.context().addCookies([{ name, value, url: APP }]);
  await page.goto(APP + "/");
  await page.getByRole("link", { name: "工具", exact: true }).click();
  await page.getByRole("link", { name: /O型環設計/ }).click();
  await expect(page).toHaveURL(/\/tools\/oring$/);
  // 工具在 iframe 內正常計算出結果
  const frame = page.frameLocator('iframe[title="O型環設計"]');
  await expect(frame.locator("#verdict")).not.toBeEmpty();
  await expect(frame.locator("#metrics")).toContainText("%");
});

test("彈簧計算：工具頁有入口；要登入；內嵌計算器與 3D／wasm 檔可取得", async ({ page, context }) => {
  expect((await fetch(`${APP}/tools/spring`, { redirect: "manual" })).headers.get("location")).toContain("/login");
  expect((await fetch(`${APP}/spring/index.html`, { redirect: "manual" })).status).toBeGreaterThanOrEqual(300); // 未登入不給靜態檔

  const u = await createUser({ name: "彈簧人" });
  const cookie = await loginCookie(u.email);
  const asset = (p: string) => fetch(`${APP}${p}`, { headers: { cookie } });
  expect((await asset("/spring/index.html")).status).toBe(200);
  expect((await asset("/spring/spring3d.js")).status).toBe(200);
  const wasm = await asset("/spring/vendor/opencascade/replicad_single.wasm");
  expect(wasm.status).toBe(200);
  expect(wasm.headers.get("content-type")).toContain("wasm");

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto(APP + "/tools");
  await page.getByRole("link", { name: /彈簧計算/ }).click();
  await expect(page).toHaveURL(/\/tools\/spring$/);
  await expect(page.frameLocator('iframe[title="彈簧計算器"]').locator("body")).toContainText("彈簧", { timeout: 15000 });
});

test("本機啟動：工具頁有「產品3D繪圖」卡片與啟動連結；設定檔 .reg 要登入、內容是固定指令", async ({ page, context }) => {
  const u = await createUser({ name: "啟動者" });
  const cookie = await loginCookie(u.email);
  expect((await fetch(`${APP}/tools/launcher/3d`, { redirect: "manual" })).status).toBe(307); // 沒登入：導向登入頁
  expect((await fetch(`${APP}/tools/launcher/不存在`, { headers: { cookie } })).status).toBe(404);

  const res = await fetch(`${APP}/tools/launcher/3d`, { headers: { cookie } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toContain("mprojects-3d-setup.reg");
  const buf = Buffer.from(await res.arrayBuffer());
  expect([buf[0], buf[1]]).toEqual([0xff, 0xfe]); // UTF-16 LE BOM
  const txt = buf.subarray(2).toString("utf16le");
  expect(txt).toContain("Windows Registry Editor Version 5.00");
  expect(txt).toContain("[HKEY_CURRENT_USER\\Software\\Classes\\mprojects-3d]"); // 只寫目前使用者
  expect(txt).toContain('"URL Protocol"=""');
  expect(txt).toContain('cmd.exe /c start \\"\\" /D \\"D:\\\\AI_Claude\\\\產品3D繪圖網頁\\" \\"D:\\\\AI_Claude\\\\產品3D繪圖網頁\\\\產品3D繪圖啟動.bat\\"');
  expect(txt).not.toContain("%1"); // 不把網址參數帶進指令

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  const card = page.locator('[data-testid="launcher"][data-launcher="3d"]');
  await expect(card).toContainText("產品3D繪圖");
  await expect(card.getByRole("link", { name: "▶ 啟動" })).toHaveAttribute("href", "mprojects-3d:run");
  await expect(card.getByRole("link", { name: /下載設定檔/ })).toHaveAttribute("href", "/tools/launcher/3d");
  await page.goto("/tools?q=彈簧");
  await expect(page.getByTestId("launcher")).toHaveCount(0);
});

test("應力應變模擬：工具頁有入口；要登入；用 iframe 嵌入外部網頁，CSP 允許該來源", async ({ page, context }) => {
  expect((await fetch(`${APP}/tools/mec-sim`, { redirect: "manual" })).headers.get("location")).toContain("/login");
  const cookie = await loginCookie((await createUser({ name: "模擬人" })).email);
  const res = await fetch(`${APP}/tools/mec-sim`, { headers: { cookie } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-security-policy")).toContain("frame-src 'self' https://rboneone-png.github.io");

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  await page.getByRole("link", { name: /應力應變模擬/ }).click();
  await expect(page).toHaveURL(/\/tools\/mec-sim$/);
  await expect(page.locator('iframe[title="應力應變模擬"]')).toHaveAttribute("src", "https://rboneone-png.github.io/Mec_simulation/");
  await expect(page.getByRole("link", { name: /在新分頁開啟/ })).toHaveAttribute("href", "https://rboneone-png.github.io/Mec_simulation/");
});

test("3D 零件組裝：工具頁有入口；要登入；範例零件能讀進來、能匯出 STEP，沒有 CSP 錯誤", async ({ page, context }) => {
  expect((await fetch(`${APP}/tools/assembly`, { redirect: "manual" })).headers.get("location")).toContain("/login");
  expect((await fetch(`${APP}/assembly/index.html`, { redirect: "manual" })).status).toBeGreaterThanOrEqual(300);
  const cookie = await loginCookie((await createUser({ name: "組裝人" })).email);
  const asset = (p: string) => fetch(`${APP}${p}`, { headers: { cookie } });
  expect((await asset("/assembly/vendor/occt/occt-import-js.wasm")).status).toBe(200);
  expect((await asset("/assembly/vendor/three/three.module.js")).status).toBe(200);
  expect((await asset("/assembly/samples/pin.step")).status).toBe(200);

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  const bad: string[] = [];
  page.on("console", (m) => { if (/content security policy|refused to/i.test(m.text())) bad.push(m.text()); });
  page.on("pageerror", (e) => bad.push(e.message));
  await page.goto("/tools");
  await page.getByRole("link", { name: /3D 零件組裝/ }).click();
  await expect(page).toHaveURL(/\/tools\/assembly$/);
  const f = page.frameLocator('iframe[title="3D 零件組裝"]');
  // app.js 是 module，載完才綁按鈕事件：還沒讀進零件就再按一次（只在 0 個時才按，不會重複加入）
  await expect(async () => {
    if ((await f.locator("#count").textContent()) === "0") await f.locator("#bSample").click();
    await expect(f.locator("#count")).not.toHaveText("0", { timeout: 4000 });
  }).toPass({ timeout: 45_000 });
  await expect(f.locator("#count")).toHaveText("3", { timeout: 60_000 });
  const dl = page.waitForEvent("download", { timeout: 120_000 });
  await f.locator("#bExport").click(); // 用 OpenCascade（與彈簧計算共用的檔案）匯出 STEP
  const file = await (await dl).path(); // 無頭瀏覽器對中文檔名只會給 "download"，所以檢查內容
  expect(readFileSync(file, "utf8")).toContain("ISO-10303-21");
  expect(bad).toEqual([]);
});

test("CPK 常態分析：工具頁有入口；要登入；內建頁面能算出 Cpk", async ({ page, context }) => {
  expect((await fetch(`${APP}/tools/cpk`, { redirect: "manual" })).headers.get("location")).toContain("/login");
  expect((await fetch(`${APP}/cpk/index.html`, { redirect: "manual" })).status).toBeGreaterThanOrEqual(300); // 未登入不給靜態檔
  const cookie = await loginCookie((await createUser({ name: "製程人" })).email);
  expect((await fetch(`${APP}/cpk/index.html`, { headers: { cookie } })).status).toBe(200);

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  const bad: string[] = [];
  page.on("console", (m) => { if (/content security policy/i.test(m.text())) bad.push(m.text()); });
  page.on("pageerror", (e) => bad.push(e.message));
  await page.goto("/tools");
  await page.getByRole("link", { name: /CPK 常態分析/ }).click();
  await expect(page).toHaveURL(/\/tools\/cpk$/);
  const f = page.frameLocator('iframe[title="CPK 常態分析"]');
  await f.locator("#demo").click(); // 載入範例：100 筆、規格 9.95～10.05
  await expect(f.locator("#kpis")).toContainText("Cpk（短期）");
  await expect(f.locator("#verdict")).toContainText("製程等級");
  await expect(f.locator("#hist svg")).toBeVisible();
  expect(bad).toEqual([]);
});

test("2D CAD：工具頁有入口；要登入；用 iframe 嵌入外部網頁，CSP 允許該來源", async ({ page, context }) => {
  expect((await fetch(`${APP}/tools/cad-2d`, { redirect: "manual" })).headers.get("location")).toContain("/login");
  const cookie = await loginCookie((await createUser({ name: "繪圖人" })).email);
  const res = await fetch(`${APP}/tools/cad-2d`, { headers: { cookie } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-security-policy")).toContain("frame-src 'self' https://rboneone-png.github.io");

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  await page.getByRole("link", { name: /2D CAD/ }).click();
  await expect(page).toHaveURL(/\/tools\/cad-2d$/);
  await expect(page.locator('iframe[title="2D CAD"]')).toHaveAttribute("src", "https://rboneone-png.github.io/2DCad/");
  await expect(page.getByRole("link", { name: /在新分頁開啟/ })).toHaveAttribute("href", "https://rboneone-png.github.io/2DCad/");
});

test("本機啟動：文件比較工具（.html）也有卡片與設定檔，用預設瀏覽器開啟", async ({ page, context }) => {
  const cookie = await loginCookie((await createUser({ name: "比較人" })).email);
  const res = await fetch(`${APP}/tools/launcher/doc-compare`, { headers: { cookie } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toContain("mprojects-doccompare-setup.reg");
  const txt = Buffer.from(await res.arrayBuffer()).subarray(2).toString("utf16le");
  expect(txt).toContain("[HKEY_CURRENT_USER\\Software\\Classes\\mprojects-doccompare]");
  expect(txt).toContain('cmd.exe /c start \\"\\" /D \\"D:\\\\AI_Claude\\" \\"D:\\\\AI_Claude\\\\文件比較工具.html\\"');
  expect(txt).not.toContain("%1");
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  const card = page.locator('[data-testid="launcher"][data-launcher="doc-compare"]');
  await expect(card).toContainText("文件比較工具");
  await expect(card.getByRole("link", { name: "▶ 啟動" })).toHaveAttribute("href", "mprojects-doccompare:run");
  await expect(card.getByRole("link", { name: /下載設定檔/ })).toHaveAttribute("href", "/tools/launcher/doc-compare");
});

test("本機啟動：MechSim Studio（.exe）卡片與設定檔，指令固定、工作目錄是軟體資料夾", async ({ page, context }) => {
  const cookie = await loginCookie((await createUser({ name: "模擬軟體" })).email);
  const res = await fetch(`${APP}/tools/launcher/mechsim`, { headers: { cookie } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toContain("mprojects-mechsim-setup.reg");
  const txt = Buffer.from(await res.arrayBuffer()).subarray(2).toString("utf16le");
  expect(txt).toContain("[HKEY_CURRENT_USER\\Software\\Classes\\mprojects-mechsim]");
  expect(txt).toContain('cmd.exe /c start \\"\\" /D \\"D:\\\\MechSimStudio\\" \\"D:\\\\MechSimStudio\\\\MechSimStudio_Protected.exe\\"');
  expect(txt).not.toContain("%1");
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/tools");
  const card = page.locator('[data-testid="launcher"][data-launcher="mechsim"]');
  await expect(card).toContainText("MechSim Studio");
  await expect(card.getByRole("link", { name: "▶ 啟動" })).toHaveAttribute("href", "mprojects-mechsim:run");
});
