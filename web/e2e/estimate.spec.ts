import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, worker, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "工時專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: worker.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } } });
  const mk = (title: string, extra: object = {}) => db.task.create({ data: { projectId: p.id, title, ...extra } });
  return { P: p.id, owner, worker, mk, o: await loginCookie(owner.email), w: await loginCookie(worker.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const patch = (cookie: string, id: string, body: object) => api("PATCH", `/api/tasks/${id}`, { cookie, body });

test("預估工時 API：設定、改、清除、記活動；範圍與型別檢查；權限", async () => {
  const s = await setup();
  const t = await s.mk("估一下");
  expect((await patch(s.w, t.id, { estimateHours: 2.5 })).body).toMatchObject({ estimateHours: 2.5 });
  expect(await db.taskActivity.findFirst({ where: { taskId: t.id, field: "estimate" } })).toMatchObject({ fromValue: null, toValue: "2.5" });
  await patch(s.w, t.id, { estimateHours: 2.5 }); // 沒變不記
  expect(await db.taskActivity.count({ where: { taskId: t.id, field: "estimate" } })).toBe(1);
  expect((await patch(s.w, t.id, { estimateHours: 3.456 })).body.estimateHours).toBe(3.46); // 最多兩位小數
  expect(await db.taskActivity.findFirst({ where: { taskId: t.id, field: "estimate" }, orderBy: { createdAt: "desc" } })).toMatchObject({ fromValue: "2.5", toValue: "3.46" });
  expect((await patch(s.w, t.id, { estimateHours: null })).body.estimateHours).toBeNull();

  for (const bad of [0, -1, 1001, "3", true]) expect((await patch(s.w, t.id, { estimateHours: bad })).status, String(bad)).toBe(400);
  expect((await patch(s.v, t.id, { estimateHours: 1 })).status).toBe(403);
  expect((await patch(s.x, t.id, { estimateHours: 1 })).status).toBe(404);
});

test("儀表板：未完成預估工時總和與每位成員的預估（已完成的不算）；沒人填預估就不顯示", async ({ page }) => {
  const s = await setup();
  await s.mk("A1", { assigneeId: s.worker.id, estimateHours: 3 });
  await s.mk("A2", { assigneeId: s.worker.id, estimateHours: 1.5, status: "in_progress" });
  await s.mk("A3", { assigneeId: s.worker.id, estimateHours: 10, status: "done" });
  await s.mk("U1", { estimateHours: 2 });
  await s.mk("U2");
  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/dashboard`);
  await expect(page.getByTestId("tile")).toHaveText([/未完成4/, /最近 7 天完成/, /已逾期0/, /完成率20%/, /未完成預估工時6\.5h/]);
  const rows = page.getByTestId("workload-row");
  await expect(rows.nth(0)).toContainText("阿工");
  await expect(rows.nth(0).getByTestId("workload-value")).toContainText("預估 4.5h");
  await expect(rows.nth(1)).toContainText("未指派");
  await expect(rows.nth(1).getByTestId("workload-value")).toContainText("預估 2h");

  const none = await setup();
  await none.mk("沒填預估");
  await page.context().addCookies([{ name: "session", value: none.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${none.P}/dashboard`);
  await expect(page.getByTestId("tile")).toHaveCount(4);
  await expect(page.getByTestId("workload-value").first()).not.toContainText("預估");
});

test("瀏覽器：任務詳情填預估工時（失焦儲存）→ 看板卡片顯示 ⏱；清空會移除", async ({ page }) => {
  const s = await setup();
  const t = await s.mk("要估的任務");
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${t.id}`);
  const input = page.getByLabel("預估工時（小時）");
  await input.fill("4.5");
  await input.blur();
  await expect.poll(async () => (await db.task.findUniqueOrThrow({ where: { id: t.id } })).estimateHours).toBe(4.5);
  await expect(page.getByText("設定預估工時為 4.5 小時")).toBeVisible();
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card-estimate")).toHaveText("⏱ 4.5h");

  await page.goto(`/projects/${s.P}/tasks/${t.id}`);
  await page.getByLabel("預估工時（小時）").fill("");
  await page.getByLabel("預估工時（小時）").blur();
  await expect.poll(async () => (await db.task.findUniqueOrThrow({ where: { id: t.id } })).estimateHours).toBeNull();
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card-estimate")).toHaveCount(0);
});

test("預估工時會跟著：複製任務、複製專案、重複任務的下一次、匯出匯入 CSV", async () => {
  const s = await setup();
  const t = await s.mk("有預估", { estimateHours: 2.5, repeat: "daily" });

  const copy = await api("POST", `/api/tasks/${t.id}/duplicate`, { cookie: s.o });
  expect((await db.task.findUniqueOrThrow({ where: { id: copy.body.id } })).estimateHours).toBe(2.5);

  await patch(s.o, t.id, { status: "done" });
  const next = await db.task.findFirstOrThrow({ where: { repeatedFrom: { sourceId: t.id } } });
  expect(next.estimateHours).toBe(2.5);

  const proj = await api("POST", `/api/projects/${s.P}/duplicate`, { cookie: s.o });
  expect((await db.task.findMany({ where: { projectId: proj.body.id, title: "有預估" } })).every((x) => x.estimateHours === 2.5)).toBe(true);

  const csv = await (await fetch(`${APP}/api/projects/${s.P}/export?format=csv`, { headers: { cookie: s.o } })).text();
  expect(csv).toContain("預估工時");
  const other = await db.project.create({ data: { name: "匯入目的地", members: { create: { userId: s.owner.id, role: "owner" } } } });
  const imp = await api("POST", `/api/projects/${other.id}/import`, { cookie: s.o, body: { csv } });
  expect(imp.status).toBe(200);
  expect((await db.task.findMany({ where: { projectId: other.id, title: "有預估" } })).map((x) => x.estimateHours)).toContain(2.5);

  const bad = await api("POST", `/api/projects/${other.id}/import`, { cookie: s.o, body: { csv: "標題,預估工時\n壞的,abc\n負的,-2\n好的,1.5", dryRun: true } });
  expect(bad.body.tasks.map((x: { title: string }) => x.title)).toEqual(["好的"]);
  expect(bad.body.errors).toHaveLength(2);
  expect(bad.body.errors[0].message).toContain("看不懂的預估工時");
});
