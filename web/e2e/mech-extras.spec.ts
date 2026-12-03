import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const R = Math.random().toString(36).slice(2, 8);
async function setup() {
  const u = await createUser({ name: "小工" });
  const cookie = await loginCookie(u.email);
  const r = await api("POST", "/api/mech/projects", { cookie, body: { name: `延伸${R}`, grade: "B", pm: "小王", owner: "小李", due: "2099-01-01" } });
  return { u, cookie, id: r.body.id as string, code: r.body.code as string };
}

test("API：複製專案、手動新增紀錄、單案檢核表 CSV", async () => {
  const s = await setup();
  expect((await api("POST", `/api/mech/projects/${s.id}/logs`, { cookie: s.cookie, body: { text: "" } })).status).toBe(400);
  expect((await api("POST", `/api/mech/projects/${s.id}/logs`, { cookie: s.cookie, body: { text: `客戶來電${R}` } })).status).toBe(201);
  expect(await db.mechLog.count({ where: { projectId: s.id, text: `📝 客戶來電${R}` } })).toBe(1);
  expect((await api("POST", `/api/mech/projects/${s.id}/logs`, { body: { text: "x" } })).status).toBe(401);

  const first = (await db.mechCheck.findFirst({ where: { projectId: s.id }, orderBy: { order: "asc" } }))!;
  await db.mechCheck.update({ where: { id: first.id }, data: { done: true, ev: "報告-9" } });
  const dup = await api("POST", `/api/mech/projects/${s.id}/duplicate`, { cookie: s.cookie });
  expect(dup.status).toBe(201);
  const c = await db.mechProject.findUnique({ where: { id: dup.body.id }, include: { checks: true } });
  expect(c).toMatchObject({ name: `延伸${R}（複製）`, grade: "B", pm: "小王", due: "2099-01-01" });
  expect(c!.code).not.toBe(s.code);
  expect(c!.checks.length).toBeGreaterThan(0);
  expect(c!.checks.some((k) => k.done)).toBe(false);
  expect((await api("POST", `/api/mech/projects/nope/duplicate`, { cookie: s.cookie })).status).toBe(404);

  const exp = await fetch(`${APP}/api/mech/projects/${s.id}/export`, { headers: { cookie: s.cookie } });
  const text = await exp.text();
  expect(exp.headers.get("content-type")).toContain("text/csv");
  expect(text).toContain("檢核項目");
  expect(text).toContain("報告-9");
  expect((await fetch(`${APP}/api/mech/projects/${s.id}/export`)).status).toBe(401);
});

test("瀏覽器：看板排序與燈號統計可篩選、並記住；專案頁新增紀錄、上下一案、複製專案", async ({ page, context }) => {
  const s = await setup();
  await api("POST", "/api/mech/projects", { cookie: s.cookie, body: { name: `逾期${R}`, grade: "B", due: "2020-01-01" } });
  await context.addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto(`${APP}/mech`);
  const lights = page.getByTestId("light-summary");
  await expect(lights.getByRole("button", { name: /^紅燈/ })).toBeVisible();
  await lights.getByRole("button", { name: /^紅燈/ }).click();
  await expect(page.getByTestId("mech-card").filter({ hasText: `逾期${R}` })).toBeVisible();
  await expect(page.getByTestId("mech-card").filter({ hasText: `延伸${R}` })).toHaveCount(0);
  await page.getByLabel("排序").selectOption("code");
  await page.reload();
  await expect(page.getByLabel("排序")).toHaveValue("code"); // 記住
  await expect(page.getByLabel("燈號")).toHaveValue("red");
  await page.getByLabel("燈號").selectOption("");

  await page.goto(`${APP}/mech/${s.id}`);
  await expect(page.getByRole("link", { name: /上一案/ }).or(page.getByRole("link", { name: /下一案/ })).first()).toBeVisible();
  await page.getByLabel("新增紀錄").fill(`會議結論${R}`);
  await page.getByRole("region", { name: "紀錄" }).getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByTestId("mech-log")).toContainText(`會議結論${R}`);
  await page.getByRole("button", { name: /複製專案/ }).click();
  await expect(page.getByLabel("專案名稱")).toHaveValue(`延伸${R}（複製）`);
});

test("總覽：本週到期清單", async ({ page, context }) => {
  const s = await setup();
  const d = new Date(); d.setDate(d.getDate() + 3);
  const due = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  await db.mechProject.update({ where: { id: s.id }, data: { due } });
  await context.addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto(`${APP}/mech/overview`);
  await expect(page.getByTestId("due-week")).toContainText(`延伸${R}`);
});
