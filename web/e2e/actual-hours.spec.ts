import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "實際工時", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  return { P: p.id, mk: (title: string, extra: object = {}) => db.task.create({ data: { projectId: p.id, title, ...extra } }), o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const patch = (cookie: string, id: string, body: object) => api("PATCH", `/api/tasks/${id}`, { cookie, body });

test("實際工時 API：設定、改、清除、記活動；範圍檢查；權限", async () => {
  const s = await setup();
  const t = await s.mk("做完了");
  expect((await patch(s.o, t.id, { actualHours: 2.5 })).body).toMatchObject({ actualHours: 2.5 });
  expect(await db.taskActivity.findFirst({ where: { taskId: t.id, field: "actual" } })).toMatchObject({ fromValue: null, toValue: "2.5" });
  await patch(s.o, t.id, { actualHours: 2.5 });
  expect(await db.taskActivity.count({ where: { taskId: t.id, field: "actual" } })).toBe(1);
  expect((await patch(s.o, t.id, { actualHours: 3.456 })).body.actualHours).toBe(3.46);
  expect((await patch(s.o, t.id, { actualHours: null })).body.actualHours).toBeNull();
  for (const bad of [0, -1, 1001, "3"]) expect((await patch(s.o, t.id, { actualHours: bad })).status, String(bad)).toBe(400);
  expect((await patch(s.v, t.id, { actualHours: 1 })).status).toBe(403);
  expect((await patch(s.x, t.id, { actualHours: 1 })).status).toBe(404);
});

test("瀏覽器：填實際工時 → 看板顯示；超過預估變紅", async ({ page }) => {
  const s = await setup();
  const t = await s.mk("要記的任務", { estimateHours: 2 });
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${t.id}`);
  const input = page.getByLabel("實際工時（小時）");
  await input.fill("3");
  await input.blur();
  await expect.poll(async () => (await db.task.findUniqueOrThrow({ where: { id: t.id } })).actualHours).toBe(3);
  await expect(page.getByText("記錄實際工時 3 小時")).toBeVisible();
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card-actual")).toHaveText("✔ 3h");
  await expect(page.getByTestId("card-actual")).toHaveClass(/text-red-600/);
});
