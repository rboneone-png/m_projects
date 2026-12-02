import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "編輯" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "範本專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } } });
  const t = await db.task.create({
    data: { projectId: p.id, title: "上線檢查", description: "照清單做", priority: "high", assigneeId: owner.id, dueDate: new Date("2099-01-01"), checklist: { create: [{ text: "備份", position: 0, done: true }, { text: "發佈", position: 1 }] } },
  });
  return { P: p.id, T: t.id, o: await loginCookie(owner.email), e: await loginCookie(editor.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const save = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/templates`, { cookie, body });

test("API：存範本、用範本建任務（帶檢查清單、不帶負責人與日期）、同名覆蓋、刪除；權限", async () => {
  const s = await setup();
  const r = await save(s.e, s.P, { taskId: s.T, name: "上線" });
  expect(r.status).toBe(201);
  expect((await api("GET", `/api/projects/${s.P}/templates`, { cookie: s.v })).body.templates).toEqual([{ id: r.body.id, name: "上線", title: "上線檢查", priority: "high", items: 2 }]);

  const used = await api("POST", `/api/projects/${s.P}/templates/${r.body.id}`, { cookie: s.e });
  expect(used.status).toBe(201);
  const t = await db.task.findUniqueOrThrow({ where: { id: used.body.id }, include: { checklist: { orderBy: { position: "asc" } } } });
  expect(t).toMatchObject({ title: "上線檢查", description: "照清單做", priority: "high", status: "todo", assigneeId: null, dueDate: null });
  expect(t.checklist.map((c) => [c.text, c.done])).toEqual([["備份", false], ["發佈", false]]); // 全部未勾選

  // 同名覆蓋：改了任務再存
  await db.task.update({ where: { id: s.T }, data: { title: "新版檢查" } });
  expect((await save(s.e, s.P, { taskId: s.T, name: "上線" })).body.id).toBe(r.body.id);
  expect((await api("GET", `/api/projects/${s.P}/templates`, { cookie: s.e })).body.templates[0].title).toBe("新版檢查");

  // 驗證與權限
  expect((await save(s.e, s.P, { taskId: s.T, name: "" })).status).toBe(400);
  expect((await save(s.e, s.P, { taskId: "nope", name: "x" })).status).toBe(400);
  expect((await save(s.v, s.P, { taskId: s.T, name: "檢視者" })).status).toBe(403);
  expect((await api("POST", `/api/projects/${s.P}/templates/${r.body.id}`, { cookie: s.v })).status).toBe(403);
  expect((await api("GET", `/api/projects/${s.P}/templates`, { cookie: s.x })).status).toBe(404);
  const other = await db.project.create({ data: { name: "別的專案", members: { create: { userId: (await db.user.findFirstOrThrow({ where: { name: "老闆" }, orderBy: { createdAt: "desc" } })).id, role: "owner" } } } });
  expect((await api("POST", `/api/projects/${other.id}/templates/${r.body.id}`, { cookie: s.o })).status).toBe(404); // 範本不能跨專案用
  expect((await api("DELETE", `/api/projects/${s.P}/templates/${r.body.id}`, { cookie: s.v })).status).toBe(403);
  expect((await api("DELETE", `/api/projects/${s.P}/templates/${r.body.id}`, { cookie: s.e })).status).toBe(200);
  expect((await api("DELETE", `/api/projects/${s.P}/templates/${r.body.id}`, { cookie: s.e })).status).toBe(404);
});

test("上限：每個專案最多 30 個範本，覆蓋同名不受影響", async () => {
  const s = await setup();
  for (let i = 0; i < 30; i++) expect((await save(s.o, s.P, { taskId: s.T, name: `範本${i}` })).status).toBe(201);
  expect((await save(s.o, s.P, { taskId: s.T, name: "第31個" })).status).toBe(400);
  expect((await save(s.o, s.P, { taskId: s.T, name: "範本3" })).status).toBe(201);
});

test("瀏覽器：任務詳情另存為範本 → 看板從範本新增 → 刪除範本", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("templates")).toHaveCount(0);

  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  page.once("dialog", (d) => d.accept("上線流程"));
  await page.getByRole("button", { name: "另存為範本" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已存成範本「上線流程」" })).toBeVisible();

  await page.goto(`/projects/${s.P}`);
  await page.getByText("📋 從範本新增（1）").click();
  await page.getByRole("button", { name: "＋ 上線流程" }).click();
  await expect.poll(() => db.task.count({ where: { projectId: s.P, title: "上線檢查" } })).toBe(2);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "刪除範本 上線流程" }).click();
  await expect.poll(() => db.taskTemplate.count({ where: { projectId: s.P } })).toBe(0);
});
