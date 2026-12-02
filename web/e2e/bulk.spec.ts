import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, worker, viewer, outsider, stranger] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "Vivi" }), createUser({ name: "路人" }), createUser({ name: "非成員" })]);
  const p = await db.project.create({
    data: { name: "批次專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: worker.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const other = await db.project.create({ data: { name: "別的專案", members: { create: [{ userId: owner.id, role: "owner" }] } } });
  const mk = (title: string, extra: object = {}) => db.task.create({ data: { projectId: p.id, title, ...extra } });
  const [a, b, c] = [await mk("任務一", { position: 1 }), await mk("任務二", { position: 2 }), await mk("任務三", { position: 3 })];
  const foreign = await db.task.create({ data: { projectId: other.id, title: "外專案" } });
  return {
    P: p.id, a: a.id, b: b.id, c: c.id, foreign: foreign.id, owner, worker, stranger,
    o: await loginCookie(owner.email), w: await loginCookie(worker.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email),
  };
}
const bulk = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/tasks/bulk`, { cookie, body });

test.describe("批次 API", () => {
  test("批次改狀態：每個任務各自記活動；一次完成會觸發重複任務與解除阻擋通知", async () => {
    const s = await setup();
    await db.task.update({ where: { id: s.a }, data: { repeat: "daily" } });
    await db.task.update({ where: { id: s.c }, data: { assigneeId: s.worker.id } });
    await db.taskDependency.create({ data: { taskId: s.c, blockerId: s.b } });

    const r = await bulk(s.w, s.P, { taskIds: [s.a, s.b], patch: { status: "done" } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ count: 2 });
    expect((await db.task.findMany({ where: { id: { in: [s.a, s.b] } } })).map((t) => t.status)).toEqual(["done", "done"]);
    expect(await db.taskActivity.count({ where: { taskId: { in: [s.a, s.b] }, field: "status", toValue: "done" } })).toBe(2);
    expect(await db.task.count({ where: { repeatedFrom: { sourceId: s.a } } })).toBe(1); // 重複任務照常產生下一次
    expect(await db.notification.count({ where: { userId: s.worker.id, type: "unblocked" } })).toBe(0); // 阿工自己做的，不通知自己
    expect((await db.task.findUniqueOrThrow({ where: { id: s.c } })).status).toBe("todo"); // 沒被選到的不動
  });

  test("批次改優先級、負責人（含取消指派）、截止日；負責人會收到通知", async () => {
    const s = await setup();
    expect((await bulk(s.o, s.P, { taskIds: [s.a, s.b, s.c], patch: { priority: "high", assigneeId: s.worker.id, dueDate: "2027-06-01" } })).body).toEqual({ count: 3 });
    const rows = await db.task.findMany({ where: { projectId: s.P } });
    expect(rows.every((t) => t.priority === "high" && t.assigneeId === s.worker.id && t.dueDate?.toISOString().slice(0, 10) === "2027-06-01")).toBe(true);
    expect(await db.notification.count({ where: { userId: s.worker.id, type: "assigned" } })).toBe(3);
    await bulk(s.o, s.P, { taskIds: [s.a, s.b, s.c], patch: { assigneeId: null, dueDate: null } });
    expect((await db.task.findMany({ where: { projectId: s.P } })).every((t) => t.assigneeId === null && t.dueDate === null)).toBe(true);
  });

  test("批次刪除：任務與關聯一併移除、只動選取的", async () => {
    const s = await setup();
    const r = await bulk(s.o, s.P, { taskIds: [s.a, s.b], delete: true });
    expect(r.body).toEqual({ count: 2 });
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(1);
    expect(await db.task.findUnique({ where: { id: s.c } })).not.toBeNull();
  });

  test("輸入檢查與權限：空選取、超量、沒有欄位、別專案任務、非成員負責人、檢視者、非成員", async () => {
    const s = await setup();
    expect((await bulk(s.o, s.P, { taskIds: [], patch: { status: "done" } })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: Array.from({ length: 101 }, (_, i) => `x${i}`), patch: { status: "done" } })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: [s.a], patch: {} })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: [s.a], patch: { status: "bad" } })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: [s.a], patch: { title: "x" } })).status).toBe(400); // 只能改這幾個欄位
    expect((await bulk(s.o, s.P, { taskIds: [s.a] })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: [s.a], patch: { status: "done" }, delete: true })).status).toBe(400);

    // 混進別專案的任務：整批都不動
    expect((await bulk(s.o, s.P, { taskIds: [s.a, s.foreign], patch: { status: "done" } })).status).toBe(400);
    expect((await bulk(s.o, s.P, { taskIds: [s.a, s.foreign], delete: true })).status).toBe(400);
    expect((await db.task.findUniqueOrThrow({ where: { id: s.a } })).status).toBe("todo");
    expect((await db.task.findUniqueOrThrow({ where: { id: s.foreign } })).status).toBe("todo");

    // 指派給不是成員的人：整批都不動
    expect((await bulk(s.o, s.P, { taskIds: [s.a, s.b], patch: { assigneeId: s.stranger.id } })).status).toBe(403);
    expect(await db.task.count({ where: { projectId: s.P, assigneeId: s.stranger.id } })).toBe(0);

    expect((await bulk(s.v, s.P, { taskIds: [s.a], patch: { status: "done" } })).status).toBe(403);
    expect((await bulk(s.x, s.P, { taskIds: [s.a], delete: true })).status).toBe(404);
    expect((await api("POST", `/api/projects/${s.P}/tasks/bulk`, { body: { taskIds: [s.a], delete: true } })).status).toBe(401);
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(3);
  });
});

test("瀏覽器：選取多個 → 批次改狀態與優先級 → 批次刪除；檢視者沒有選取按鈕", async ({ page, browser }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByLabel("選取「任務一」")).toHaveCount(0);
  await page.getByRole("button", { name: "☑ 選取多個" }).click();
  await expect(page.getByTestId("selected-count")).toHaveText("已選 0 個");
  await expect(page.getByLabel("批次改狀態")).toHaveCount(0); // 沒選任何任務時不顯示動作

  await page.getByLabel("選取「任務一」").check();
  await page.getByLabel("選取「任務二」").check();
  await expect(page.getByTestId("selected-count")).toHaveText("已選 2 個");
  await page.getByLabel("批次改狀態").selectOption("in_progress");
  await expect.poll(async () => db.task.count({ where: { projectId: s.P, status: "in_progress" } })).toBe(2);
  await expect(page.getByTestId("selected-count")).toHaveText("已選 0 個"); // 套用後清空選取
  await expect(page.locator("h2", { hasText: "進行中" })).toContainText("2");

  await page.getByRole("button", { name: "全選目前顯示的" }).click();
  await expect(page.getByTestId("selected-count")).toHaveText("已選 3 個");
  await page.getByLabel("批次改優先級").selectOption("low");
  await expect.poll(async () => db.task.count({ where: { projectId: s.P, priority: "low" } })).toBe(3);

  await page.getByLabel("選取「任務三」").check();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "刪除", exact: true }).click();
  await expect.poll(async () => db.task.count({ where: { projectId: s.P } })).toBe(2);
  await expect(page.getByTestId("card")).toHaveCount(2);
  await page.getByRole("button", { name: "✕ 結束選取" }).click();
  await expect(page.getByLabel("選取「任務一」")).toHaveCount(0);

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const vp = await ctx.newPage();
  await vp.goto(`${APP}/projects/${s.P}`);
  await expect(vp.getByRole("button", { name: /選取多個/ })).toHaveCount(0);
  await ctx.close();
});
