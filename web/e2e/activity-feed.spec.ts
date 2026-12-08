import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie, openProjectMenu } from "./helpers";

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "動態專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  const other = await db.project.create({ data: { name: "別的專案", members: { create: [{ userId: owner.id, role: "owner" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "登入頁" } });
  const o = await db.task.create({ data: { projectId: other.id, title: "別專案的任務" } });
  return { P: p.id, T: t.id, owner, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email), otherTask: o.id };
}
const at = (min: number) => new Date(Date.now() - min * 60_000);

test("專案動態：活動與留言合併、由新到舊、只含這個專案、非成員 404", async ({ page }) => {
  const s = await setup();
  await db.taskActivity.create({ data: { taskId: s.T, actorId: s.owner.id, field: "status", fromValue: "todo", toValue: "done", createdAt: at(10) } });
  await db.comment.create({ data: { taskId: s.T, authorId: s.owner.id, body: "請看 @[Vivi](mention:x) 的設計", createdAt: at(5) } });
  await db.taskActivity.create({ data: { taskId: s.T, actorId: s.owner.id, field: "priority", fromValue: "low", toValue: "high", viaAi: true, createdAt: at(1) } });
  await db.taskActivity.create({ data: { taskId: s.otherTask, actorId: s.owner.id, field: "title", fromValue: "a", toValue: "b" } });

  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await openProjectMenu(page);
  await page.locator("header").getByRole("link", { name: "📰 動態" }).click();
  await page.waitForURL(`**/projects/${s.P}/activity`);
  const items = page.getByTestId("feed").getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("老闆 在 登入頁：把優先級從 低 改成 高");
  await expect(items.nth(0)).toContainText("透過 AI");
  await expect(items.nth(1)).toContainText("老闆 在 登入頁 留言：請看 @Vivi 的設計");
  await expect(items.nth(2)).toContainText("把狀態從 待辦 改成 完成");
  await expect(page.getByText("別專案的任務")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "載入更早的動態" })).toHaveCount(0);

  await items.nth(2).getByRole("link", { name: "登入頁" }).click();
  await page.waitForURL(`**/projects/${s.P}/tasks/${s.T}`);

  expect((await fetch(`${APP}/projects/${s.P}/activity`, { headers: { cookie: s.x }, redirect: "manual" })).status).toBe(404);
});

test("專案動態：超過 50 筆分頁，沒有重複也沒有漏", async ({ page }) => {
  const s = await setup();
  await db.taskActivity.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ taskId: s.T, actorId: s.owner.id, field: "title", fromValue: `舊${i}`, toValue: `新${i}`, createdAt: at(200 - i) })) });
  await db.comment.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ taskId: s.T, authorId: s.owner.id, body: `留言${i}`, createdAt: at(100 - i * 3 + 0.5) })) });

  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/activity`);
  const items = page.getByTestId("feed").getByRole("listitem");
  await expect(items).toHaveCount(50);
  await page.getByRole("link", { name: "載入更早的動態" }).click();
  await page.waitForURL(/before=/);
  const rest = await items.count();
  expect(rest).toBeGreaterThan(0);
  // 全部：60 筆活動（含建立任務沒有）＋ 20 筆留言 → 兩頁合計 80
  expect(50 + rest).toBe(80);
  await expect(page.getByRole("link", { name: "載入更早的動態" })).toHaveCount(0);
  // 亂填的 before 不會壞
  await page.goto(`/projects/${s.P}/activity?before=abc`);
  await expect(items).toHaveCount(50);
});
