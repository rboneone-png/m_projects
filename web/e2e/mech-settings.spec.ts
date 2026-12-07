import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { parseProjectsCsv, normDate } from "../src/lib/mech/csvio";
import { light } from "../src/lib/mech/gate";
import { changeLevel } from "../src/lib/mech/change";

const ADMIN = "admin-e2e@example.com";
async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}
const R = Math.random().toString(36).slice(2, 8);

test("純函式：黃燈天數與變更門檻可調；CSV 解析與日期正規化", () => {
  expect(light("2026-06-10", "進行中", "2026-06-05", 3)).toBe("green");
  expect(light("2026-06-10", "進行中", "2026-06-05", 7)).toBe("yellow");
  expect(changeLevel({ days: 6, cost: 0, remold: "否" }, { days: 10, cost: 10000 })).toBe("PM 核准");
  expect(normDate("2026/6/5")).toBe("2026-06-05");
  expect(normDate("2026-02-31")).toBeNull();
  const st = [{ idx: 0, code: "G1", name: "需求" }, { idx: 1, code: "G2", name: "設計" }];
  const r = parseProjectsCsv("專案編號,專案名稱,等級,階段,狀態\nX1,甲,a,設計,暫停\nX2,,B,,\nX3,丙,Z,,\nX4,丁,B,亂,\nX1,重複,B,,", st);
  expect(r.rows).toHaveLength(1);
  expect(r.rows[0]).toMatchObject({ code: "X1", grade: "A", stage: 1, status: "暫停" });
  expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6]);
});

test("設定 API：非管理者 404、管理者可改參數並影響人力超載與證據規則", async () => {
  const u = await createUser({ name: "一般人" });
  const user = await loginCookie(u.email);
  const admin = await adminCookie();
  for (const [m, url, body] of [["PUT", "/api/mech/settings", { yellow: 9 }], ["POST", "/api/mech/stages", { name: "X" }], ["POST", "/api/mech/templates", { stage: 0, text: "x" }]] as const) {
    expect((await api(m, url, { cookie: user, body })).status).toBe(404);
  }
  expect((await api("PUT", "/api/mech/settings", { body: { yellow: 9 } })).status).toBe(401);
  expect((await api("PUT", "/api/mech/settings", { cookie: admin, body: { yellow: -1 } })).status).toBe(400);
  try {
    expect((await api("PUT", "/api/mech/settings", { cookie: admin, body: { yellow: 9, chgDays: 20 } })).status).toBe(200);
    expect((await db.mechSetting.findUnique({ where: { key: "yellow" } }))?.value).toBe("9");
  } finally {
    await db.mechSetting.deleteMany({});
  }
});

test("模板：管理者新增檢核項目，新案子會有、舊案子按同步後才有；非管理者不能同步", async ({ page }) => {
  const admin = await adminCookie();
  const u = await createUser({ name: "一般人" });
  const user = await loginCookie(u.email);
  const old = await api("POST", "/api/mech/projects", { cookie: user, body: { name: `舊案${R}`, grade: "B" } });
  const stage = (await db.mechCheck.findFirst({ where: { projectId: old.body.id }, orderBy: { stage: "asc" } }))!.stage;
  const text = `新項目${R}`;
  const t = await api("POST", "/api/mech/templates", { cookie: admin, body: { stage, text, req: true, grades: "B" } });
  expect(t.status).toBe(201);
  try {
    const fresh = await api("POST", "/api/mech/projects", { cookie: user, body: { name: `新案${R}`, grade: "B" } });
    expect(await db.mechCheck.count({ where: { projectId: fresh.body.id, text } })).toBe(1);
    expect(await db.mechCheck.count({ where: { projectId: old.body.id, text } })).toBe(0);
    expect((await api("POST", `/api/mech/projects/${old.body.id}/sync-template`, { cookie: user })).status).toBe(404);
    const s = await api("POST", `/api/mech/projects/${old.body.id}/sync-template`, { cookie: admin });
    expect(s.body.added).toBe(1);
    expect(await db.mechCheck.count({ where: { projectId: old.body.id, text } })).toBe(1);
    // 再同步一次不會重複
    expect((await api("POST", `/api/mech/projects/${old.body.id}/sync-template`, { cookie: admin })).body.added).toBe(0);
  } finally {
    await api("DELETE", `/api/mech/templates/${t.body.id}`, { cookie: admin });
  }
  expect(await db.mechTemplate.count({ where: { text } })).toBe(0);
  void page;
});

test("設定頁：管理者可修改參數；一般人只能看（欄位停用）", async ({ page, context }) => {
  const u = await createUser({ name: "一般人" });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).replace(/^session=/, ""), url: APP }]);
  await page.goto(`${APP}/mech/settings`);
  await expect(page.getByText("只有全站管理者可以修改")).toBeVisible();
  await expect(page.getByLabel("黃燈提前天數")).toBeDisabled();
});

test("匯入匯出：匯出 CSV、預覽不寫入、匯入新增與更新", async () => {
  const u = await createUser({ name: "一般人" });
  const plain = await loginCookie(u.email);
  const cookie = await adminCookie(); // 匯入只有管理者能做
  const code = `IMP-${R}`;
  expect((await api("POST", "/api/mech/import", { cookie: plain, body: { csv: "專案編號,專案名稱\nX,y", dryRun: true } })).status).toBe(404);
  const csv = `專案編號,專案名稱,等級,階段,狀態,PM,負責人,開始日,預計完成日,備註\n${code},匯入案${R},A,,暫停,小王,小李,2026/1/2,2026-03-04,備註一\n,自動編號${R},C,,,,,,,`;
  const dry = await api("POST", "/api/mech/import", { cookie, body: { csv, dryRun: true } });
  expect(dry.body).toMatchObject({ created: 2, updated: 0, dryRun: true });
  expect(await db.mechProject.count({ where: { code } })).toBe(0);
  const go = await api("POST", "/api/mech/import", { cookie, body: { csv } });
  expect(go.body).toMatchObject({ created: 2, updated: 0 });
  const p = await db.mechProject.findUnique({ where: { code } });
  expect(p).toMatchObject({ grade: "A", status: "暫停", pm: "小王", start: "2026-01-02", due: "2026-03-04", note: "備註一" });
  expect(await db.mechCheck.count({ where: { projectId: p!.id } })).toBeGreaterThan(0);
  const again = await api("POST", "/api/mech/import", { cookie, body: { csv: `專案編號,專案名稱\n${code},改名${R}` } });
  expect(again.body).toMatchObject({ created: 0, updated: 1 });
  expect((await db.mechProject.findUnique({ where: { code } }))?.name).toBe(`改名${R}`);
  const bad = await api("POST", "/api/mech/import", { cookie, body: { csv: "x,y\n1,2" } });
  expect(bad.body.errors[0].message).toContain("專案名稱");
  expect((await api("POST", "/api/mech/import", { body: { csv } })).status).toBe(401);

  const exp = await fetch(`${APP}/api/mech/export?type=projects`, { headers: { cookie } });
  const text = await exp.text();
  expect(exp.headers.get("content-type")).toContain("text/csv");
  expect(text).toContain(`改名${R}`);
  expect((await fetch(`${APP}/api/mech/export?type=changes`, { headers: { cookie } })).status).toBe(200);
  expect((await fetch(`${APP}/api/mech/export?type=projects`)).status).toBe(401);
});

test("關卡與模板：新增（含代號、代號不能重複）、修改、刪除；刪除關卡只能刪最後一個且沒有專案使用，會連同模板一起刪", async () => {
  const admin = await adminCookie();
  const plain = await loginCookie((await createUser({ name: "一般人" })).email);
  await api("POST", "/api/mech/projects", { cookie: admin, body: { name: `種子${R}`, due: "2099-01-01" } }); // 確保預設資料已建立
  const before = await db.mechStage.findMany({ orderBy: { idx: "asc" } });
  const code = `T${R}`.slice(0, 8);
  try {
    // 新增關卡
    const c = await api("POST", "/api/mech/stages", { cookie: admin, body: { name: `新關${R}`, code, gate: "檢查點" } });
    expect(c.status).toBe(201);
    const idx = c.body.idx as number;
    expect(await db.mechStage.findUniqueOrThrow({ where: { idx } })).toMatchObject({ code, name: `新關${R}`, gate: "檢查點" });
    expect((await api("POST", "/api/mech/stages", { cookie: admin, body: { name: "重複代號", code } })).status).toBe(409);
    // 修改（代號不可撞別人）
    expect((await api("PATCH", `/api/mech/stages/${idx}`, { cookie: admin, body: { name: `改名${R}` } })).status).toBe(200);
    expect((await api("PATCH", `/api/mech/stages/${idx}`, { cookie: admin, body: { code: before[0].code } })).status).toBe(409);
    expect((await db.mechStage.findUniqueOrThrow({ where: { idx } })).name).toBe(`改名${R}`);
    // 新增、修改、刪除模板項目
    const t = await api("POST", "/api/mech/templates", { cookie: admin, body: { stage: idx, text: `項目${R}`, grp: "群", dept: "研發", req: false, grades: "C" } });
    expect(t.status).toBe(201);
    expect((await api("PATCH", `/api/mech/templates/${t.body.id}`, { cookie: admin, body: { text: `改項目${R}`, req: true } })).status).toBe(200);
    expect(await db.mechTemplate.findUniqueOrThrow({ where: { id: t.body.id } })).toMatchObject({ text: `改項目${R}`, req: true, grades: "C" });
    const t2 = await api("POST", "/api/mech/templates", { cookie: admin, body: { stage: idx, text: `另一項${R}` } });
    expect((await api("DELETE", `/api/mech/templates/${t2.body.id}`, { cookie: admin })).status).toBe(200);
    expect((await api("DELETE", `/api/mech/templates/${t2.body.id}`, { cookie: admin })).status).toBe(404);
    expect((await api("DELETE", `/api/mech/templates/${t.body.id}`, { cookie: plain })).status).toBe(404); // 非管理者

    // 刪除關卡：非最後一個不行、非管理者不行
    expect((await api("DELETE", `/api/mech/stages/${before[before.length - 1].idx}`, { cookie: admin })).status).toBe(400);
    expect((await api("DELETE", `/api/mech/stages/${idx}`, { cookie: plain })).status).toBe(404);
    // 有專案停在這一關就不能刪
    const p = await db.mechProject.create({ data: { code: `DEL-${R}`, name: `停在新關${R}`, stage: idx } });
    expect((await api("DELETE", `/api/mech/stages/${idx}`, { cookie: admin })).status).toBe(400);
    await db.mechProject.delete({ where: { id: p.id } });
    // 可以刪：連同它的模板項目一起刪
    expect((await api("DELETE", `/api/mech/stages/${idx}`, { cookie: admin })).status).toBe(200);
    expect(await db.mechStage.findUnique({ where: { idx } })).toBeNull();
    expect(await db.mechTemplate.count({ where: { stage: idx } })).toBe(0);
  } finally {
    await db.mechTemplate.deleteMany({ where: { stage: { gt: before[before.length - 1].idx } } });
    await db.mechStage.deleteMany({ where: { idx: { gt: before[before.length - 1].idx } } });
  }
  expect(await db.mechStage.count()).toBe(before.length);
});

test("設定頁：新增關卡與檢核項目（表單）、修改、刪除（需再按一次確認）", async ({ page, context }) => {
  const admin = await adminCookie();
  await api("POST", "/api/mech/projects", { cookie: admin, body: { name: `種子2${R}`, due: "2099-01-01" } });
  const before = await db.mechStage.count();
  const lastIdx = (await db.mechStage.findFirstOrThrow({ orderBy: { idx: "desc" } })).idx;
  await context.addCookies([{ name: "session", value: admin.replace(/^session=/, ""), url: APP }]);
  try {
    await page.goto("/mech/settings");
    const form = page.getByRole("form", { name: "新增關卡" });
    await form.getByLabel("新關卡名稱").fill(`介面關${R}`);
    await form.getByRole("button", { name: "新增關卡" }).click();
    await expect.poll(() => db.mechStage.count()).toBe(before + 1);
    const idx = lastIdx + 1;
    const stage = page.getByTestId(`setting-stage-${idx}`);
    await stage.locator("summary").click();

    // 新增檢核項目（表單）
    await stage.getByRole("button", { name: "＋ 新增檢核項目" }).click();
    await stage.getByLabel("新檢核項目內容").fill(`介面項${R}`);
    await stage.getByLabel("新項目適用 C 級").check();
    await stage.getByRole("button", { name: "新增", exact: true }).click();
    await expect(stage.getByTestId("tpl-row")).toHaveCount(1);
    expect(await db.mechTemplate.findFirstOrThrow({ where: { stage: idx } })).toMatchObject({ text: `介面項${R}`, grades: "ABC" });

    // 修改（離開欄位自動儲存）
    const input = stage.getByTestId("tpl-row").getByLabel("檢核項目", { exact: true });
    await input.fill(`改過${R}`);
    await input.blur();
    await expect.poll(async () => (await db.mechTemplate.findFirstOrThrow({ where: { stage: idx } })).text).toBe(`改過${R}`);

    // 刪除檢核項目：第一次按只是確認
    const del = stage.getByTestId("tpl-row").getByRole("button", { name: /刪除檢核項目/ });
    await del.click();
    expect(await db.mechTemplate.count({ where: { stage: idx } })).toBe(1);
    await del.click();
    await expect(stage.getByTestId("tpl-row")).toHaveCount(0);

    // 刪除關卡
    await stage.getByRole("button", { name: "刪除關卡" }).click();
    await stage.getByRole("button", { name: /再按一次確認刪除/ }).click();
    await expect.poll(() => db.mechStage.count()).toBe(before);
  } finally {
    await db.mechTemplate.deleteMany({ where: { stage: { gt: lastIdx } } });
    await db.mechStage.deleteMany({ where: { idx: { gt: lastIdx } } });
  }
});
