import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openProjectMenu } from "./helpers";

async function setup(name = "設定測試專案") {
  const [owner, editor, viewer] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Eddie" }), createUser({ name: "Vivi" })]);
  const project = await db.project.create({
    data: {
      name,
      description: "原本的描述",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v, x] = await Promise.all([owner, editor, viewer, await createUser({ name: "路人" })].map((u) => loginCookie(u.email)));
  return { owner, P: project.id, o, e, v, x };
}

test.describe("專案設定 API", () => {
  test("擁有者可以改名稱與描述（前後空白會去掉）；沒給的欄位不變；空內容不改任何東西", async () => {
    const s = await setup();
    const patch = (body: object) => api("PATCH", `/api/projects/${s.P}`, { cookie: s.o, body });
    const r = await patch({ name: "  新名稱  ", description: "  新描述  " });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: s.P, name: "新名稱", description: "新描述", weeklyReport: false, dailyRisk: false, archivedAt: null, wipLimit: null, color: null });
    expect((await patch({ description: "" })).body).toMatchObject({ name: "新名稱", description: "" }); // 描述可以清空
    expect((await patch({ weeklyReport: true })).body).toMatchObject({ name: "新名稱", weeklyReport: true });
    expect((await patch({})).status).toBe(200);
    const row = await db.project.findUniqueOrThrow({ where: { id: s.P } });
    expect(row).toMatchObject({ name: "新名稱", description: "", weeklyReport: true });
  });

  test("欄位驗證：名稱不能空白、最多 100 字；描述最多 1000 字；型別要對；不能帶多的欄位", async () => {
    const s = await setup();
    const patch = (body: object) => api("PATCH", `/api/projects/${s.P}`, { cookie: s.o, body });
    expect((await patch({ name: "   " })).status).toBe(400);
    expect((await patch({ name: "x".repeat(101) })).status).toBe(400);
    expect((await patch({ name: "x".repeat(100) })).status).toBe(200);
    expect((await patch({ description: "x".repeat(1001) })).status).toBe(400);
    expect((await patch({ description: "x".repeat(1000) })).status).toBe(200);
    expect((await patch({ name: 123 })).status).toBe(400);
    expect((await patch({ role: "owner" })).status).toBe(400);
  });

  test("只有擁有者能改（編輯者、檢視者 403；非成員 404；未登入 401）", async () => {
    const s = await setup();
    const body = { name: "被改掉" };
    expect((await api("PATCH", `/api/projects/${s.P}`, { cookie: s.e, body })).status).toBe(403);
    expect((await api("PATCH", `/api/projects/${s.P}`, { cookie: s.v, body })).status).toBe(403);
    expect((await api("PATCH", `/api/projects/${s.P}`, { cookie: s.x, body })).status).toBe(404);
    expect((await api("PATCH", `/api/projects/${s.P}`, { body })).status).toBe(401);
    expect((await db.project.findUniqueOrThrow({ where: { id: s.P } })).name).toBe("設定測試專案");
  });

  test("建立專案：名稱最多 100 字、描述最多 1000 字", async () => {
    const s = await setup();
    expect((await api("POST", "/api/projects", { cookie: s.o, body: { name: "x".repeat(101) } })).status).toBe(400);
    expect((await api("POST", "/api/projects", { cookie: s.o, body: { name: "好", description: "x".repeat(1001) } })).status).toBe(400);
    expect((await api("POST", "/api/projects", { cookie: s.o, body: { name: "x".repeat(100), description: "x".repeat(1000) } })).status).toBe(200);
  });
});

test("瀏覽器：只有擁有者看得到「設定」；改名後專案頁更新；刪除要輸入專案名稱確認，刪除後回到首頁", async ({ page, browser }) => {
  const s = await setup("要被刪除的專案");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 編輯者：沒有設定連結，直接進網址是 404
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  const ep = await ctx.newPage();
  await ep.goto(`${APP}/projects/${s.P}`);
  await openProjectMenu(ep);
  await expect(ep.locator("header").getByRole("link", { name: "⚙️ 設定" })).toHaveCount(0);
  expect((await ep.request.get(`${APP}/projects/${s.P}/settings`)).status()).toBe(404);
  await ctx.close();
  const stranger = await fetch(`${APP}/projects/${s.P}/settings`, { headers: { cookie: s.x } });
  expect(stranger.status).toBe(404);

  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await openProjectMenu(page);
  await page.locator("header").getByRole("link", { name: "⚙️ 設定" }).click();
  await page.waitForURL(`**/projects/${s.P}/settings`);

  // 改名
  const save = page.getByRole("button", { name: "儲存" });
  await expect(save).toBeDisabled(); // 沒改動時不能按
  await page.getByLabel("專案名稱", { exact: true }).fill("已改名的專案");
  await page.getByLabel("專案描述").fill("新的描述");
  await save.click();
  await expect(page.getByRole("status")).toHaveText("✓ 已儲存");
  await expect.poll(async () => (await db.project.findUniqueOrThrow({ where: { id: s.P } })).name).toBe("已改名的專案");
  await page.getByLabel("專案名稱", { exact: true }).fill("   ");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "不能是空的" })).toBeVisible();
  await page.getByLabel("專案名稱", { exact: true }).fill("已改名的專案");

  await page.getByRole("link", { name: /← 已改名的專案/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "已改名的專案" })).toBeVisible();
  await expect(page.getByText(/新的描述/)).toBeVisible();

  // 刪除：要輸入「目前的」專案名稱
  await page.goto(`/projects/${s.P}/settings`);
  const del = page.getByRole("button", { name: "永久刪除這個專案" });
  await expect(del).toBeDisabled();
  await page.getByLabel("輸入專案名稱確認刪除").fill("要被刪除的專案"); // 舊名稱不算
  await expect(del).toBeDisabled();
  await page.getByLabel("輸入專案名稱確認刪除").fill("已改名的專案");
  await expect(del).toBeEnabled();
  await del.click();
  await page.waitForURL(`${APP}/`);
  await expect(page.getByText("已改名的專案")).toHaveCount(0);
  expect(await db.project.count({ where: { id: s.P } })).toBe(0);
  expect(errors).toEqual([]);
});
