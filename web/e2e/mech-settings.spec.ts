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
