import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, login, loginCookie, mailsTo, sleep, uniqueEmail } from "./helpers";

const ADMIN = "admin-e2e@example.com"; // 與 playwright.config.ts 的 ADMIN_EMAILS 相同
const HOUR = 3600_000;

async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}
const tokenOf = (link: string) => new URL(link).searchParams.get("token")!;
const complete = (link: string, password: string) => api("POST", "/api/auth/complete", { body: { token: tokenOf(link), password } });
const invite = (cookie: string | undefined, name: string, email: string) => api("POST", "/api/admin/invites", { cookie, body: { name, email } });
const hoursLeft = (iso: string) => (new Date(iso).getTime() - Date.now()) / HOUR;

// 「自行註冊」是全站設定：每個測試結束都還原，避免影響其他測試檔
test.afterEach(async () => {
  await db.setting.deleteMany({ where: { key: "auth.registration" } });
});

test.describe("邀請新使用者", () => {
  test("產生一次性連結（3 天內有效、不寄信）；對方設定密碼後建立帳號並自動登入；連結只能用一次", async () => {
    const admin = await adminCookie();
    const email = uniqueEmail("invitee").toUpperCase().replace("@EXAMPLE.COM", "@example.com"); // 大寫的 Email 也要能用
    const r = await invite(admin, "  新同事  ", `  ${email}  `);
    expect(r.status).toBe(200);
    expect(r.body.link.startsWith(`${APP}/set-password?token=`)).toBe(true);
    expect(r.body).toMatchObject({ name: "新同事", email: email.toLowerCase() });
    expect(hoursLeft(r.body.expiresAt)).toBeGreaterThan(71.9);
    expect(hoursLeft(r.body.expiresAt)).toBeLessThan(72.1);

    // 資料庫只存雜湊，不存連結裡的 token
    expect(await db.emailToken.count({ where: { tokenHash: tokenOf(r.body.link) } })).toBe(0);
    await sleep(300);
    expect(mailsTo(email.toLowerCase())).toHaveLength(0); // 不寄信

    const done = await complete(r.body.link, "Passw0rd-invited-1");
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ name: "新同事", email: email.toLowerCase() });
    expect(done.cookie).toMatch(/^session=/); // 自動登入
    expect((await login(email.toLowerCase(), "Passw0rd-invited-1")).status).toBe(200);

    expect((await complete(r.body.link, "Another-pass-123")).status).toBe(400); // 只能用一次
  });

  test("重新邀請同一個 Email：舊連結失效；已有帳號的 Email 回 409", async () => {
    const admin = await adminCookie();
    const email = uniqueEmail("again");
    const a = await invite(admin, "第一次", email);
    const b = await invite(admin, "第二次", email);
    expect(a.body.link).not.toBe(b.body.link);
    expect((await complete(a.body.link, "Passw0rd-old-link")).status).toBe(400);
    expect((await complete(b.body.link, "Passw0rd-new-link")).body.name).toBe("第二次");

    const dup = await invite(admin, "重複", email);
    expect(dup.status).toBe(409);
    expect(dup.body.error).toContain("已經有帳號");
  });

  test("輸入驗證；只有管理者能用（其他人 404、未登入 401）", async () => {
    const admin = await adminCookie();
    expect((await invite(admin, "   ", uniqueEmail())).status).toBe(400);
    expect((await invite(admin, "名字", "not-an-email")).status).toBe(400);
    expect((await invite(admin, "x".repeat(101), uniqueEmail())).status).toBe(400);
    expect((await api("POST", "/api/admin/invites", { cookie: admin, body: { name: "n", email: uniqueEmail(), role: "owner" } })).status).toBe(400);

    const plain = await loginCookie((await createUser()).email);
    expect((await invite(plain, "名字", uniqueEmail())).status).toBe(404);
    expect((await invite(undefined, "名字", uniqueEmail())).status).toBe(401);
  });
});

test.describe("幫使用者重設密碼", () => {
  test("產生連結（24 小時內有效）；設定新密碼後舊密碼與舊登入都失效；連結只能用一次", async () => {
    const admin = await adminCookie();
    const u = await createUser({ name: "忘記密碼的人", password: "Old-password-123" });
    const oldSession = await loginCookie(u.email, "Old-password-123");
    expect((await api("GET", "/api/account", { cookie: oldSession })).status).toBe(200);

    const r = await api("POST", `/api/admin/users/${u.id}/reset-link`, { cookie: admin });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: "忘記密碼的人", email: u.email });
    expect(r.body.link.startsWith(`${APP}/set-password?token=`)).toBe(true);
    expect(hoursLeft(r.body.expiresAt)).toBeGreaterThan(23.9);
    expect(hoursLeft(r.body.expiresAt)).toBeLessThan(24.1);

    expect((await complete(r.body.link, "New-password-4567")).status).toBe(200);
    expect((await login(u.email, "Old-password-123")).status).toBe(401);
    expect((await login(u.email, "New-password-4567")).status).toBe(200);
    expect((await api("GET", "/api/account", { cookie: oldSession })).status).toBe(401); // 其他裝置登出
    expect((await complete(r.body.link, "Third-password-789")).status).toBe(400);
  });

  test("重新產生會讓舊連結失效；找不到使用者 404；只有管理者能用", async () => {
    const admin = await adminCookie();
    const u = await createUser();
    const a = await api("POST", `/api/admin/users/${u.id}/reset-link`, { cookie: admin });
    const b = await api("POST", `/api/admin/users/${u.id}/reset-link`, { cookie: admin });
    expect((await complete(a.body.link, "Passw0rd-stale-1")).status).toBe(400);
    expect((await complete(b.body.link, "Passw0rd-fresh-1")).status).toBe(200);

    expect((await api("POST", "/api/admin/users/nope/reset-link", { cookie: admin })).status).toBe(404);
    const plain = await loginCookie((await createUser()).email);
    expect((await api("POST", `/api/admin/users/${u.id}/reset-link`, { cookie: plain })).status).toBe(404);
    expect((await api("POST", `/api/admin/users/${u.id}/reset-link`)).status).toBe(401);
  });
});

test.describe("自行註冊開關", () => {
  const setOpen = (cookie: string | undefined, body: unknown) => api("PATCH", "/api/admin/registration", { cookie, body });

  test("關閉後：註冊 403、註冊頁與登入頁不再引導註冊；邀請連結照常可用；重新開放後恢復", async ({ page }) => {
    const admin = await adminCookie();
    expect((await api("GET", "/api/admin/registration", { cookie: admin })).body).toEqual({ open: true }); // 預設開放
    expect((await setOpen(admin, { open: false })).body).toEqual({ open: false });
    expect((await api("GET", "/api/admin/registration", { cookie: admin })).body).toEqual({ open: false });

    const reg = await api("POST", "/api/auth/register", { body: { name: "路人", email: uniqueEmail() } });
    expect(reg.status).toBe(403);
    expect(reg.body.error).toBe("目前不開放自行註冊，請聯絡網站管理者取得邀請連結");

    await page.goto("/register");
    await expect(page.getByTestId("registration-closed")).toContainText("目前不開放自行註冊");
    await expect(page.getByPlaceholder("姓名")).toHaveCount(0);
    await page.goto("/login");
    await expect(page.getByRole("link", { name: "忘記密碼？" })).toBeVisible();
    await expect(page.getByRole("link", { name: "註冊新帳號" })).toHaveCount(0);

    // 邀請不受影響
    const email = uniqueEmail("closed");
    const inv = await invite(admin, "被邀請的人", email);
    expect((await complete(inv.body.link, "Passw0rd-closed-1")).status).toBe(200);

    expect((await setOpen(admin, { open: true })).body).toEqual({ open: true });
    expect((await api("POST", "/api/auth/register", { body: { name: "路人", email: uniqueEmail() } })).status).toBe(200);
    await page.goto("/login");
    await expect(page.getByRole("link", { name: "註冊新帳號" })).toBeVisible();
  });

  test("驗證與權限：只接受布林值；只有管理者能看與改", async () => {
    const admin = await adminCookie();
    expect((await setOpen(admin, { open: "no" })).status).toBe(400);
    expect((await setOpen(admin, { open: false, extra: 1 })).status).toBe(400);
    const plain = await loginCookie((await createUser()).email);
    expect((await setOpen(plain, { open: false })).status).toBe(404);
    expect((await api("GET", "/api/admin/registration", { cookie: plain })).status).toBe(404);
    expect((await setOpen(undefined, { open: false })).status).toBe(401);
    expect((await api("GET", "/api/admin/registration", { cookie: admin })).body).toEqual({ open: true }); // 沒被改到
  });
});

test("瀏覽器：邀請新使用者、複製連結、對方開連結設定密碼；幫人產生重設連結；關閉自行註冊", async ({ page, browser }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const admin = await adminCookie();
  await createUser({ name: "瀏覽器重設對象" });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await page.context().addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);

  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "管理", exact: true }).click();
  await page.waitForURL("**/admin/users");
  await expect(page.getByRole("heading", { name: "👥 使用者與邀請" })).toBeVisible();

  // 邀請
  const email = uniqueEmail("browser");
  await page.getByRole("textbox", { name: "姓名" }).fill("瀏覽器新同事");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "產生邀請連結" }).click();
  const box = page.getByTestId("issued");
  await expect(box).toContainText("已邀請 瀏覽器新同事");
  const link = await box.getByRole("textbox", { name: "連結" }).inputValue();
  expect(link.startsWith(`${APP}/set-password?token=`)).toBe(true);
  await box.getByRole("button", { name: "📋 複製連結" }).click();
  await expect(box.getByRole("status")).toHaveText("已複製");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  // 對方（沒登入）打開連結設定密碼
  const ctx = await browser.newContext();
  const guest = await ctx.newPage();
  await guest.goto(link);
  await expect(guest.getByText("瀏覽器新同事")).toBeVisible();
  await guest.getByPlaceholder("新密碼（至少 8 字元）").fill("Passw0rd-browser-1");
  await guest.getByPlaceholder("再輸入一次").fill("Passw0rd-browser-1");
  await guest.getByRole("button", { name: "建立帳號" }).click();
  await guest.waitForURL(`${APP}/`);
  await expect(guest.locator("header")).toContainText("瀏覽器新同事");
  await ctx.close();
  expect((await db.user.findUniqueOrThrow({ where: { email } })).name).toBe("瀏覽器新同事");

  // 重設
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "幫 瀏覽器重設對象 產生重設連結" }).click();
  await expect(page.getByTestId("issued")).toContainText("已為 瀏覽器重設對象");
  expect(await page.getByRole("textbox", { name: "連結" }).inputValue()).toContain("/set-password?token=");
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(page.getByTestId("issued")).toHaveCount(0);

  // 關閉自行註冊
  const checkbox = page.getByRole("checkbox", { name: /開放任何人自行註冊/ });
  await expect(checkbox).toBeChecked();
  await checkbox.uncheck();
  await expect.poll(async () => (await db.setting.findUnique({ where: { key: "auth.registration" } }))?.value).toBe("closed");
  expect(errors).toEqual([]);
});

test("手機寬度：管理者看得到右上角「管理」連結，一般成員沒有", async ({ page, context }) => {
  const normal = await createUser({ name: "一般人" });
  await page.setViewportSize({ width: 375, height: 700 });
  await context.addCookies([{ name: "session", value: (await adminCookie()).split("=")[1], url: APP }]);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "管理", exact: true })).toBeVisible();
  await context.clearCookies();
  await context.addCookies([{ name: "session", value: (await loginCookie(normal.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "管理", exact: true })).toHaveCount(0);
});
