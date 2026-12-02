import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "檢視專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  await db.task.createMany({ data: [{ projectId: p.id, title: "急件", priority: "high" }, { projectId: p.id, title: "普通件" }] });
  return { P: p.id, owner, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const save = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/views`, { cookie, body });

test("API：儲存、同名覆蓋、清理條件、空條件與超量被擋；各人獨立；權限", async () => {
  const s = await setup();
  const r = await save(s.o, s.P, { name: "急件", query: "prio=high&bogus=1&due=zzz" });
  expect(r.status).toBe(201);
  expect(r.body.query).toBe("prio=high"); // 不認得的條件被丟掉
  const again = await save(s.o, s.P, { name: "急件", query: "who=me" });
  expect(again.body.id).toBe(r.body.id);
  expect(again.body.query).toBe("who=me");
  expect((await api("GET", `/api/projects/${s.P}/views`, { cookie: s.o })).body.views).toHaveLength(1);

  expect((await save(s.o, s.P, { name: "空的", query: "" })).status).toBe(400);
  expect((await save(s.o, s.P, { name: "", query: "who=me" })).status).toBe(400);
  expect((await save(s.o, s.P, { name: "x".repeat(31), query: "who=me" })).status).toBe(400);
  for (let i = 0; i < 19; i++) expect((await save(s.o, s.P, { name: `v${i}`, query: "who=me" })).status).toBe(201);
  expect((await save(s.o, s.P, { name: "第21個", query: "who=me" })).status).toBe(400);
  expect((await save(s.o, s.P, { name: "v3", query: "prio=low" })).status).toBe(201); // 覆蓋同名不受上限影響

  // 檢視者也能存，而且互不影響
  expect((await save(s.v, s.P, { name: "我的", query: "due=overdue" })).status).toBe(201);
  expect((await api("GET", `/api/projects/${s.P}/views`, { cookie: s.v })).body.views).toHaveLength(1);
  const mine = (await api("GET", `/api/projects/${s.P}/views`, { cookie: s.v })).body.views[0];
  expect((await api("DELETE", `/api/projects/${s.P}/views/${mine.id}`, { cookie: s.o })).status).toBe(404); // 別人的
  expect((await save(s.x, s.P, { name: "偷", query: "who=me" })).status).toBe(404);
  expect((await api("GET", `/api/projects/${s.P}/views`, { cookie: s.x })).status).toBe(404);
  expect((await api("DELETE", `/api/projects/${s.P}/views/${mine.id}`, { cookie: s.v })).status).toBe(200);
});

test("瀏覽器：存目前篩選 → 清除後從下拉套用 → 刪除", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByLabel("我的檢視")).toHaveCount(0);
  await expect(page.getByTestId("view-save-open")).toHaveCount(0); // 沒篩選不能存
  await page.getByLabel("優先級").selectOption("high");
  await expect(page.getByTestId("filter-count")).toHaveText("符合 1 / 2 個任務");
  await page.getByTestId("view-save-open").click();
  await page.getByLabel("檢視名稱").fill("只看急的");
  await page.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(page.getByLabel("我的檢視")).toBeVisible();
  await expect(page.getByTestId("view-delete")).toContainText("只看急的");

  await page.getByRole("button", { name: "清除篩選" }).click();
  await expect(page.getByTestId("filter-count")).toHaveCount(0);
  await page.getByLabel("我的檢視").selectOption({ label: "只看急的" });
  await expect(page.getByTestId("filter-count")).toHaveText("符合 1 / 2 個任務");
  await expect(page).toHaveURL(/prio=high/);

  await page.getByTestId("view-delete").click();
  await expect(page.getByLabel("我的檢視")).toHaveCount(0);
  expect(await db.savedView.count({ where: { projectId: s.P } })).toBe(0);
});
