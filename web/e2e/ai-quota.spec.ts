import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, mockLog } from "./helpers";

const ADMIN = "admin-e2e@example.com"; // 與 playwright.config.ts 的 ADMIN_EMAILS 相同

async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}

async function setup(names: [string, string] = ["Alice", "Bob"]) {
  const [alice, bob] = await Promise.all([createUser({ name: names[0] }), createUser({ name: names[1] })]);
  const project = await db.project.create({
    data: { name: "額度專案", members: { create: [{ userId: alice.id, role: "editor" }, { userId: bob.id, role: "editor" }] } },
  });
  const [a, b, admin] = await Promise.all([loginCookie(alice.email), loginCookie(bob.email), adminCookie()]);
  return { alice, bob, P: project.id, a, b, admin };
}

/** 手動產生一份週報（現在唯一會計次的 AI 功能） */
const ask = async (cookie: string, projectId: string, keepLimit = false) => {
  // 測試環境每個專案每小時只能產生 2 份週報（REPORT_MAX_PER_HOUR）；這裡要測的是 AI 次數，所以每次先清掉專案限制
  if (!keepLimit) await db.rateLimit.deleteMany({ where: { key: `report:${projectId}` } });
  const r = await api("POST", `/api/projects/${projectId}/reports`, { cookie });
  return { status: r.status, body: r.body };
};
const quota = async (cookie: string) => (await api("GET", "/api/ai/quota", { cookie })).body;
const adminPatch = (cookie: string, path: string, body: object) => api("PATCH", path, { cookie, body });
const setUser = (cookie: string, id: string, body: object) => adminPatch(cookie, `/api/admin/ai/users/${id}`, body);

// 全站預設是共用的：每個測試結束都還原，避免影響其他測試檔
test.afterEach(async () => {
  await db.setting.deleteMany({ where: { key: { startsWith: "ai." } } });
});

test.describe("模型", () => {
  test("預設用 Sonnet 5.5（週報）", async () => {
    const s = await setup();
    const before = mockLog().length;
    await ask(s.a, s.P);
    const calls = mockLog().slice(before);
    const models = calls.filter((c) => c.reportReq).map((c) => c.model);
    expect(models.length).toBeGreaterThanOrEqual(1);
    expect(new Set(models)).toEqual(new Set(["claude-sonnet-5-5"]));
  });
});

test.describe("每日次數", () => {
  test("用完回 429；每產生一份週報計 1 次；剩餘次數即時更新；別人不受影響", async () => {
    const s = await setup();
    await setUser(s.admin, s.alice.id, { dailyLimit: 2 });
    expect(await quota(s.a)).toMatchObject({ allowed: true, limit: 2, used: 0, remaining: 2, admin: false });

    expect((await ask(s.a, s.P)).status).toBe(200);
    expect((await quota(s.a)).remaining).toBe(1);
    expect((await ask(s.a, s.P)).status).toBe(200);
    const r3 = await ask(s.a, s.P);
    expect(r3.status).toBe(429);
    expect(r3.body.error).toBe("你今天的 AI 使用次數已用完（每天 2 次），明天再試，或請管理者調整");
    expect(await quota(s.a)).toMatchObject({ allowed: false, used: 2, remaining: 0 });

    expect((await ask(s.b, s.P)).status).toBe(200); // 預設 1000 次

    // 管理者調高後立刻生效
    await setUser(s.admin, s.alice.id, { dailyLimit: 3 });
    expect((await ask(s.a, s.P)).status).toBe(200);
  });

  test("同時送出多個請求也不會超過上限", async () => {
    const s = await setup();
    await setUser(s.admin, s.alice.id, { dailyLimit: 2 });
    // 專案每小時限制是分開的：開 4 個專案同時送，才測得到「每人每天次數」的上限
    const projects = await Promise.all(Array.from({ length: 4 }, (_, i) => db.project.create({ data: { name: `同時${i}`, members: { create: { userId: s.alice.id, role: "editor" } } } })));
    const results = await Promise.all(projects.map((p) => ask(s.a, p.id)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 429)).toHaveLength(2);
    const usage = await db.aiUsage.findFirstOrThrow({ where: { userId: s.alice.id } });
    expect(usage.count).toBe(2);
  });

  test("0＝不限；留空（null）＝依全站預設；全站預設可改", async () => {
    const s = await setup();
    await adminPatch(s.admin, "/api/admin/ai", { dailyLimit: 1 });
    expect(await quota(s.a)).toMatchObject({ limit: 1, remaining: 1 });
    await setUser(s.admin, s.alice.id, { dailyLimit: 0 });
    expect(await quota(s.a)).toMatchObject({ limit: 0, remaining: null, allowed: true });
    for (let i = 0; i < 3; i++) expect((await ask(s.a, s.P)).status).toBe(200);
    await setUser(s.admin, s.alice.id, { dailyLimit: null });
    expect(await quota(s.a)).toMatchObject({ limit: 1, used: 3, remaining: 0, allowed: false });
  });

  test("手動產生週報算 1 次", async () => {
    const s = await setup();
    await setUser(s.admin, s.alice.id, { dailyLimit: 2 });
    expect((await ask(s.a, s.P)).status).toBe(200);
    expect((await quota(s.a)).used).toBe(1);
    expect((await ask(s.a, s.P)).status).toBe(200);
    expect((await ask(s.a, s.P)).status).toBe(429);
  });

  test("沒有權限（非成員 404）不會計次", async () => {
    const s = await setup();
    const outsider = await loginCookie((await createUser()).email);
    expect((await ask(outsider, s.P)).status).toBe(404);
    expect((await quota(outsider)).used).toBe(0);
    expect((await quota(s.a)).used).toBe(0);
  });
});

test.describe("使用權限", () => {
  test("禁用的人 403，開放後立刻可用；全站預設禁用時只有被開放的人能用", async () => {
    const s = await setup();
    await setUser(s.admin, s.alice.id, { access: "blocked" });
    const r = await ask(s.a, s.P);
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("管理者尚未開放你使用 AI 功能，需要的話請聯絡管理者");
    expect((await api("POST", `/api/projects/${s.P}/reports`, { cookie: s.a })).status).toBe(403);
    expect(await quota(s.a)).toMatchObject({ allowed: false, reason: "blocked" });
    expect((await ask(s.b, s.P)).status).toBe(200);

    await setUser(s.admin, s.alice.id, { access: "allowed" });
    expect((await ask(s.a, s.P)).status).toBe(200);

    // 全站預設改成禁用：Bob（依預設）被擋，Alice（個別開放）可用
    await adminPatch(s.admin, "/api/admin/ai", { access: "blocked" });
    expect((await ask(s.b, s.P)).status).toBe(403);
    expect((await ask(s.a, s.P)).status).toBe(200);
    // 被擋下的請求不會用掉專案的週報次數
    await db.rateLimit.deleteMany({ where: { key: `report:${s.P}` } });
    for (let i = 0; i < 12; i++) await api("POST", `/api/projects/${s.P}/reports`, { cookie: s.b });
    expect((await db.rateLimit.findUnique({ where: { key: `report:${s.P}` } }))?.count ?? 0).toBe(0);
  });

  test("管理者本人不受限制，即使全站預設禁用、次數設 1", async () => {
    const s = await setup();
    await adminPatch(s.admin, "/api/admin/ai", { access: "blocked", dailyLimit: 1 });
    await db.project.update({ where: { id: s.P }, data: { members: { create: { userId: (await db.user.findUniqueOrThrow({ where: { email: ADMIN } })).id, role: "editor" } } } });
    expect(await quota(s.admin)).toMatchObject({ allowed: true, admin: true, remaining: null });
    for (let i = 0; i < 3; i++) expect((await ask(s.admin, s.P)).status).toBe(200);
  });
});

test.describe("管理 API 權限與驗證", () => {
  test("只有管理者能看與改；其他人 404；未登入 401", async () => {
    const s = await setup();
    for (const [m, p, b] of [
      ["GET", "/api/admin/ai", undefined],
      ["PATCH", "/api/admin/ai", { dailyLimit: 5 }],
      ["PATCH", `/api/admin/ai/users/${s.bob.id}`, { access: "blocked" }],
    ] as const) {
      expect((await api(m, p, { cookie: s.a, body: b })).status).toBe(404);
      expect((await api(m, p, { body: b })).status).toBe(401);
    }
    expect((await db.user.findUniqueOrThrow({ where: { id: s.bob.id } })).aiAccess).toBe("default");
    // 專案擁有者也不是管理者
    const owner = await createUser();
    await db.project.update({ where: { id: s.P }, data: { members: { create: { userId: owner.id, role: "owner" } } } });
    expect((await api("GET", "/api/admin/ai", { cookie: await loginCookie(owner.email) })).status).toBe(404);
  });

  test("欄位驗證：次數需 0～10000 的整數；權限只能是指定值；不能帶多的欄位；找不到使用者 404", async () => {
    const s = await setup();
    const u = (b: object) => setUser(s.admin, s.bob.id, b);
    for (const dailyLimit of [-1, 1.5, 10001, "5"]) {
      expect((await u({ dailyLimit })).status).toBe(400);
      expect((await adminPatch(s.admin, "/api/admin/ai", { dailyLimit })).status).toBe(400);
    }
    expect((await u({ access: "admin" })).status).toBe(400);
    expect((await adminPatch(s.admin, "/api/admin/ai", { access: "default" })).status).toBe(400); // 全站預設只有開放／禁用
    expect((await u({ role: "owner" })).status).toBe(400);
    expect((await setUser(s.admin, "nope", { access: "blocked" })).status).toBe(404);
    expect((await u({ access: "blocked", dailyLimit: 0 })).body).toEqual({ id: s.bob.id, access: "blocked", dailyLimit: 0 });
  });

  test("GET：全站預設、每位使用者的設定與今天／7 天用量", async () => {
    const s = await setup();
    await setUser(s.admin, s.alice.id, { dailyLimit: 5 });
    await ask(s.a, s.P);
    const body = (await api("GET", "/api/admin/ai", { cookie: s.admin })).body;
    expect(body.defaults).toEqual({ access: "allowed", dailyLimit: 1000 });
    const alice = body.users.find((u: { id: string }) => u.id === s.alice.id);
    expect(alice).toMatchObject({ access: "default", dailyLimit: 5, admin: false, today: 1, week: 1 });
    expect(body.users.find((u: { email: string }) => u.email === ADMIN).admin).toBe(true);
  });
});

test("瀏覽器：管理頁設定權限與次數；非管理者進管理頁是 404", async ({ page, browser }) => {
  // 名字要獨一無二：管理頁會列出資料庫裡所有使用者
  const s = await setup(["瀏覽器愛麗絲", "瀏覽器鮑伯"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "session", value: s.admin.split("=")[1], url: APP }]);

  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "管理", exact: true }).click();
  await page.waitForURL("**/admin/users");
  await page.getByRole("navigation", { name: "管理" }).getByRole("link", { name: "AI 使用" }).click();
  await page.waitForURL("**/admin/ai");
  await expect(page.getByRole("heading", { name: "🤖 AI 使用管理" })).toBeVisible();

  const row = (name: string) => page.getByTestId("ai-user").filter({ hasText: name });
  await expect(row("瀏覽器愛麗絲")).toBeVisible();
  await expect(row("站長")).toContainText("管理者");

  await page.getByLabel("瀏覽器愛麗絲 每天次數").fill("2");
  await page.getByLabel("瀏覽器愛麗絲 每天次數").blur();
  await expect(page.getByRole("status").filter({ hasText: "已儲存" })).toHaveText("✓ 已儲存");
  await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: s.alice.id } })).aiDailyLimit).toBe(2);
  await expect(row("瀏覽器愛麗絲").getByTestId("used")).toHaveText("0 / 2");

  await page.getByLabel("瀏覽器鮑伯 的 AI 權限").selectOption("blocked");
  await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: s.bob.id } })).aiAccess).toBe("blocked");

  await page.getByLabel("預設每天次數").fill("7");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已儲存全站預設" })).toBeVisible();
  expect((await api("GET", "/api/admin/ai", { cookie: s.admin })).body.defaults.dailyLimit).toBe(7);

  await page.getByLabel("預設每天次數").fill("-3");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "0 以上的整數" })).toBeVisible();

  // 非管理者看不到管理頁
  const bctx = await browser.newContext();
  await bctx.addCookies([{ name: "session", value: s.b.split("=")[1], url: APP }]);
  const bp = await bctx.newPage();
  await bp.goto(`${APP}/`);
  expect((await bp.request.get(`${APP}/admin/ai`)).status()).toBe(404);
  await expect(bp.locator("header").getByRole("link", { name: "管理", exact: true })).toHaveCount(0);
  await bctx.close();
  expect(errors).toEqual([]);
});
