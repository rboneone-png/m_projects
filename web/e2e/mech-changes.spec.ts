import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { changeLevel, changeProgress, parseCk } from "../src/lib/mech/change";

test("變更規則：核准層級與必要確認進度", () => {
  expect(changeLevel({ days: 5, cost: 10000, remold: "否" })).toBe("PM 核准");
  expect(changeLevel({ days: 6, cost: 0, remold: "否" })).toBe("主管/業務核准");
  expect(changeLevel({ days: 0, cost: 10001, remold: "否" })).toBe("主管/業務核准");
  expect(changeLevel({ days: 0, cost: 0, remold: "是" })).toBe("主管/業務核准");
  expect(parseCk("壞掉").every((v) => v === false)).toBe(true);
  expect(changeProgress([true, true, false, false, false, true])).toBe("2/5"); // 第 6 項是建議，不算
});

async function setup() {
  const u = await createUser({ name: "變更PM" });
  const cookie = await loginCookie(u.email);
  const r = await api("POST", "/api/mech/projects", { cookie, body: { name: "變更案", grade: "B", pm: "小王", owner: "小王", due: "2020-01-01" } });
  return { u, cookie, pid: r.body.id as string, code: r.body.code as string };
}
const body = { by: "提出者", ctype: "設計", content: "孔位右移", reason: "干涉", days: 2, cost: 500, remold: "否" };

test("API：變更單編號遞增、驗證、核准與確認項目、刪除；非登入 401", async () => {
  const s = await setup();
  const mk = (b: object) => api("POST", "/api/mech/changes", { cookie: s.cookie, body: b });
  expect((await api("POST", "/api/mech/changes", { body: { projectId: s.pid, ...body } })).status).toBe(401);
  const a = await mk({ projectId: s.pid, ...body });
  const b = await mk({ projectId: s.pid, ...body });
  expect(a.status).toBe(201);
  expect(Number(b.body.no.slice(3))).toBe(Number(a.body.no.slice(3)) + 1);
  for (const bad of [{ ...body, projectId: "nope" }, { ...body, projectId: s.pid, content: "" }, { ...body, projectId: s.pid, days: -1 }, { ...body, projectId: s.pid, ctype: "亂寫" }, { ...body, projectId: s.pid, remold: "也許" }]) {
    expect([400, 404], JSON.stringify(bad)).toContain((await mk(bad)).status);
  }
  const patch = (b: object) => api("PATCH", `/api/mech/changes/${a.body.id}`, { cookie: s.cookie, body: b });
  expect((await patch({ status: "已核准", approver: "主管" })).status).toBe(200);
  const row = await db.mechChange.findUniqueOrThrow({ where: { id: a.body.id } });
  expect(row.status).toBe("已核准");
  expect(row.adate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect((await patch({ status: "待核准" })).status).toBe(200);
  expect((await db.mechChange.findUniqueOrThrow({ where: { id: a.body.id } })).adate).toBe("");
  expect((await patch({ ck: [true, false] })).status).toBe(400); // 數量不對
  expect((await patch({ ck: [true, true, true, true, true, false] })).status).toBe(200);
  expect(parseCk((await db.mechChange.findUniqueOrThrow({ where: { id: a.body.id } })).ck)).toEqual([true, true, true, true, true, false]);
  expect((await patch({ status: "亂寫" })).status).toBe(400);
  expect((await api("DELETE", `/api/mech/changes/${b.body.id}`, { cookie: s.cookie })).status).toBe(200);
  expect(await db.mechChange.count({ where: { projectId: s.pid } })).toBe(1);
});

test("瀏覽器：新增變更、改狀態、確認項目進度；總覽顯示紅燈與待核准變更", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto("/mech/changes");
  await page.getByRole("button", { name: "＋ 新增變更" }).click();
  await page.getByLabel("專案", { exact: true }).selectOption(s.pid);
  await page.getByLabel("提出人").fill("阿明");
  await page.getByLabel("變更內容").fill("改模穴");
  await page.getByLabel("變更原因").fill("毛邊");
  await page.getByLabel("是否需修模").selectOption("是");
  await expect(page.getByTestId("new-level")).toContainText("主管/業務核准");
  await page.getByRole("button", { name: "送出申請" }).click();
  const row = page.getByTestId("change-row").filter({ hasText: "改模穴" });
  await expect(row).toBeVisible();
  await expect(row).toContainText(s.code);
  await row.getByRole("button", { name: /確認項目/ }).click();
  await page.getByRole("checkbox").first().check();
  await expect(page.getByTestId("ck-progress")).toHaveText("1/5");
  await page.getByRole("button", { name: "關閉" }).click();
  await row.getByLabel(/核准狀態/).selectOption("已核准");
  await expect.poll(async () => (await db.mechChange.findFirstOrThrow({ where: { projectId: s.pid, content: "改模穴" } })).status).toBe("已核准");

  await api("POST", "/api/mech/changes", { cookie: s.cookie, body: { projectId: s.pid, ...body } }); // 變更次數最多，排第一
  await page.goto("/mech/overview");
  await expect(page.getByTestId("attention")).toContainText("變更案"); // due 2020 → 紅燈
  await expect(page.getByTestId("top-change").first()).toContainText("變更案");
  await page.goto(`/mech/${s.pid}`);
  await expect(page.getByTestId("project-changes")).toContainText("改模穴");
});
