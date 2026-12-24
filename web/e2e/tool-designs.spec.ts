import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const URL = "/api/tools/oring/designs";
const rec = (extra: object = {}) => ({ sealType: "PISTON", service: "STATIC", unit: "MM", ringId: 20, ringCs: 3.53, ...extra });

/** 一個專案：擁有者、編輯者、檢視者，外加一個非成員 */
async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all(
    ["擁有者", "編輯者", "檢視者", "外人"].map((name) => createUser({ name })),
  );
  const p = await db.project.create({
    data: {
      name: `O型環專案${Date.now()}`,
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v, x] = await Promise.all([owner, editor, viewer, outsider].map((u) => loginCookie(u.email)));
  return { p, o, e, v, x };
}

test("共享存檔 API：範圍、權限、同名覆蓋、刪除", async () => {
  const s = await setup();
  const list = async (cookie: string) => (await api("GET", URL, { cookie })).body;
  const save = (cookie: string, body: object) => api("POST", URL, { cookie, body });

  expect((await api("GET", URL)).status).toBe(401);
  expect((await api("GET", "/api/tools/nope/designs", { cookie: s.o })).status).toBe(404);

  // 個人範圍：只有自己看得到
  expect((await save(s.e, { name: "我的", projectId: null, record: rec() })).status).toBe(200);
  expect((await list(s.e)).designs.map((d: { name: string }) => d.name)).toContain("我的");
  expect((await list(s.o)).designs.map((d: { name: string }) => d.name)).not.toContain("我的");

  // 專案範圍：成員都看得到；檢視者不能存入、外人 404
  const a = await save(s.e, { name: "活塞 Ø26", projectId: s.p.id, record: rec() });
  expect(a.status).toBe(200);
  expect((await save(s.v, { name: "x", projectId: s.p.id, record: rec() })).status).toBe(403);
  expect((await save(s.x, { name: "x", projectId: s.p.id, record: rec() })).status).toBe(404);
  const seen = (await list(s.v)).designs.find((d: { id: string }) => d.id === a.body.id);
  expect(seen).toMatchObject({ name: "活塞 Ø26", projectId: s.p.id, authorName: "編輯者", canDelete: false });
  expect(seen.record.ringCs).toBe(3.53);
  expect((await list(s.x)).designs.find((d: { id: string }) => d.id === a.body.id)).toBeUndefined();
  // 可存入的專案：檢視者看得到專案但不能存
  expect((await list(s.v)).projects).toContainEqual({ id: s.p.id, name: s.p.name, canEdit: false });
  expect((await list(s.e)).projects).toContainEqual({ id: s.p.id, name: s.p.name, canEdit: true });

  // 同範圍同名：覆蓋同一筆（別的編輯者也可以）
  const b = await save(s.o, { name: "活塞 Ø26", projectId: s.p.id, record: rec({ ringCs: 2.62 }) });
  expect(b.body.id).toBe(a.body.id);
  expect(await db.toolDesign.count({ where: { projectId: s.p.id } })).toBe(1);
  expect((await list(s.e)).designs.find((d: { id: string }) => d.id === a.body.id).record.ringCs).toBe(2.62);

  // 驗證
  for (const bad of [{ name: "", projectId: null, record: rec() }, { name: "a", projectId: null }, { name: "a", projectId: null, record: rec({ big: "x".repeat(25000) }) }, { name: "a", projectId: null, record: rec(), extra: 1 }]) {
    expect((await save(s.o, bad)).status, JSON.stringify(bad).slice(0, 80)).toBe(400);
  }

  // 刪除：檢視者、編輯者（非建立者）不行；外人 404；擁有者可以
  const del = (cookie: string, id: string) => api("DELETE", `${URL}/${id}`, { cookie });
  const c = await save(s.o, { name: "擁有者的", projectId: s.p.id, record: rec() });
  expect((await del(s.v, a.body.id)).status).toBe(403);
  expect((await del(s.e, c.body.id)).status).toBe(403);
  expect((await del(s.x, a.body.id)).status).toBe(404);
  expect((await del(s.o, a.body.id)).status).toBe(200);
  expect((await del(s.o, a.body.id)).status).toBe(404);
  // 建立者可以刪自己的；別人的個人存檔看不到
  const mine = (await list(s.e)).designs.find((d: { name: string }) => d.name === "我的");
  expect((await del(s.o, mine.id)).status).toBe(404);
  expect((await del(s.e, mine.id)).status).toBe(200);

  // 移出專案後就看不到該專案的存檔
  await db.projectMember.delete({ where: { projectId_userId: { projectId: s.p.id, userId: (await db.user.findFirstOrThrow({ where: { name: "檢視者" }, orderBy: { createdAt: "desc" } })).id } } });
  expect((await list(s.v)).designs.find((d: { id: string }) => d.id === c.body.id)).toBeUndefined();
});

test("共享存檔（瀏覽器）：存到專案 → 其他成員在存檔分頁看到並開啟；PDF 用本站元件下載", async ({ browser }) => {
  const s = await setup();
  const open = async (cookie: string) => {
    const ctx = await browser.newContext();
    await ctx.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
    const page = await ctx.newPage();
    const external: string[] = [];
    page.on("request", (r) => { if (!r.url().startsWith(APP) && !r.url().includes("fonts.g")) external.push(r.url()); });
    await page.goto(APP + "/tools/oring");
    return { page, ctx, f: page.frameLocator('iframe[title="O型環設計"]'), external };
  };

  // 編輯者存到專案
  const a = await open(s.e);
  await expect(a.f.locator("#scopeField")).toBeVisible();
  await expect(a.f.locator("#saveScope option")).toHaveCount(2); // 只有我＋這個專案
  await a.f.locator("#saveScope").selectOption({ label: `專案：${s.p.name}` });
  await a.f.locator("#saveName").fill("共享活塞");
  await a.f.locator("#f-cs").fill("2.62");
  await a.f.locator("#btnSave").click();
  await expect(a.f.locator("#saveMsg")).toContainText(`已儲存「共享活塞」到專案「${s.p.name}」`);

  // PDF：從本站載入元件並下載（CSP 只准本站 script）
  const dl = a.page.waitForEvent("download");
  await a.f.locator("#btnPdf").click();
  expect((await dl).suggestedFilename()).toMatch(/^O-ring_design_\d{8}-\d{4}\.pdf$/);
  expect(a.external).toEqual([]);

  // 檢視者：看得到、能開啟，但「存到」沒有專案、沒有刪除鈕
  const v = await open(s.v);
  await expect(v.f.locator("#saveScope option")).toHaveCount(1);
  await v.f.locator("#tabbtn-saved").click();
  const card = v.f.locator(".saved-card", { hasText: "共享活塞" });
  await expect(card).toContainText(`專案：${s.p.name}`);
  await expect(card).toContainText("由 編輯者 儲存");
  await expect(card.locator("button[data-act=del]")).toHaveCount(0);
  await card.locator("button[data-act=open]").click();
  await expect(v.f.locator("#f-cs")).toHaveValue("2.62");
  await expect(v.f.locator("#saveName")).toHaveValue("共享活塞");

  // 外人看不到
  const x = await open(s.x);
  await x.f.locator("#tabbtn-saved").click();
  await expect(x.f.locator("#savedList")).toContainText("還沒有存檔");

  // 擁有者可以刪除（按兩次）
  const o = await open(s.o);
  await o.f.locator("#tabbtn-saved").click();
  const oc = o.f.locator(".saved-card", { hasText: "共享活塞" });
  await oc.locator("button[data-act=del]").click();
  await oc.locator("button[data-act=del]").click();
  await expect(o.f.locator("#savedMsg")).toContainText("已刪除「共享活塞」");
  expect(await db.toolDesign.count({ where: { projectId: s.p.id } })).toBe(0);
  for (const c of [a, v, x, o]) await c.ctx.close();
});
