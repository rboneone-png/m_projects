import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "釘選專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "任務" } });
  const mk = (body: string, ago: number) => db.comment.create({ data: { taskId: t.id, authorId: owner.id, body, createdAt: new Date(Date.now() - ago) } });
  const c1 = await mk("第一則", 3000);
  const c2 = await mk("第二則", 2000);
  await mk("第三則", 1000);
  return { P: p.id, T: t.id, c1, c2, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}

test("API：釘選／取消；檢視者 403、非成員 404；別的留言不受影響", async () => {
  const s = await setup();
  expect((await api("PUT", `/api/comments/${s.c2.id}/pin`, { cookie: s.o })).body).toEqual({ pinned: true });
  expect((await db.comment.findUniqueOrThrow({ where: { id: s.c2.id } })).pinnedAt).not.toBeNull();
  expect((await db.comment.findUniqueOrThrow({ where: { id: s.c1.id } })).pinnedAt).toBeNull();
  expect((await api("PUT", `/api/comments/${s.c1.id}/pin`, { cookie: s.v })).status).toBe(403);
  expect((await api("PUT", `/api/comments/${s.c1.id}/pin`, { cookie: s.x })).status).toBe(404);
  expect((await api("PUT", `/api/comments/nope/pin`, { cookie: s.o })).status).toBe(404);
  expect((await api("PUT", `/api/comments/${s.c1.id}/pin`, { cookie: "" })).status).toBe(401);
  expect((await api("DELETE", `/api/comments/${s.c2.id}/pin`, { cookie: s.v })).status).toBe(403);
  expect((await api("DELETE", `/api/comments/${s.c2.id}/pin`, { cookie: s.o })).body).toEqual({ pinned: false });
  expect((await db.comment.findUniqueOrThrow({ where: { id: s.c2.id } })).pinnedAt).toBeNull();
});

test("瀏覽器：釘選後排到最上面並有標記；取消後回到原位；檢視者看得到但沒有按鈕", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  await page.getByTestId("comment").nth(1).getByRole("button", { name: "釘選" }).click();
  await expect(page.getByTestId("pinned")).toHaveCount(1);
  await expect(page.getByTestId("comment").first()).toContainText("第二則");
  await expect(page.getByTestId("comment").first().getByTestId("pinned")).toBeVisible();

  await page.context().clearCookies();
  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  await expect(page.getByTestId("comment").first()).toContainText("第二則");
  await expect(page.getByRole("button", { name: /釘選/ })).toHaveCount(0);

  await db.comment.update({ where: { id: s.c2.id }, data: { pinnedAt: null } });
  await page.reload();
  await expect(page.getByTestId("comment").first()).toContainText("第一則");
});
