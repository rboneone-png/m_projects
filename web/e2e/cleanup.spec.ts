import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

async function setup() {
  const [owner, editor, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "編輯" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "清除專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  const mk = async (title: string, status: string, days: number) => {
    const t = await db.task.create({ data: { projectId: p.id, title, status } });
    await db.$executeRaw`UPDATE Task SET updatedAt = ${ago(days).getTime()} WHERE id = ${t.id}`; // updatedAt 是 @updatedAt，直接用 SQL 設定
    return t;
  };
  const oldDone = await mk("舊完成", "done", 100);
  const newDone = await mk("新完成", "done", 5);
  const oldOpen = await mk("舊未完成", "in_progress", 400);
  await db.comment.create({ data: { taskId: oldDone.id, authorId: owner.id, body: "留言" } });
  return { P: p.id, oldDone, newDone, oldOpen, o: await loginCookie(owner.email), e: await loginCookie(editor.email), x: await loginCookie(outsider.email) };
}
const clean = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/cleanup`, { cookie, body });

test("API：預覽不刪；刪除只動「已完成且超過天數」的任務；留言一併刪；權限與驗證", async () => {
  const s = await setup();
  expect((await clean(s.o, s.P, { days: 90, dryRun: true })).body).toEqual({ count: 1, deleted: false });
  expect(await db.task.count({ where: { projectId: s.P } })).toBe(3);

  expect((await clean(s.o, s.P, { days: 7, dryRun: true })).body.count).toBe(1); // 5 天前完成的還沒到 7 天
  expect((await clean(s.o, s.P, { days: 365 })).body).toEqual({ count: 0, deleted: true }); // 100 天前的不到 365 天
  const r = await clean(s.o, s.P, { days: 90 });
  expect(r.body).toEqual({ count: 1, deleted: true });
  expect((await db.task.findMany({ where: { projectId: s.P }, orderBy: { title: "asc" } })).map((t) => t.title).sort()).toEqual(["新完成", "舊未完成"].sort());
  expect(await db.comment.count({ where: { taskId: s.oldDone.id } })).toBe(0);

  for (const bad of [{ days: 6 }, { days: 3651 }, { days: 1.5 }, { days: "90" }, {}, { days: 90, extra: 1 }]) expect((await clean(s.o, s.P, bad)).status, JSON.stringify(bad)).toBe(400);
  expect((await clean(s.e, s.P, { days: 90 })).status).toBe(403); // 編輯者不行
  expect((await clean(s.x, s.P, { days: 90 })).status).toBe(404);
});

test("瀏覽器：專案設定預覽數量 → 永久刪除", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/settings`);
  await page.getByRole("button", { name: "預覽數量" }).click();
  await expect(page.getByTestId("cleanup-count")).toHaveText("會刪除 1 個任務");
  await page.getByLabel("已完成超過幾天").selectOption("365");
  await expect(page.getByTestId("cleanup-count")).toHaveCount(0); // 改天數要重新預覽
  await page.getByLabel("已完成超過幾天").selectOption("90");
  await page.getByRole("button", { name: "預覽數量" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "永久刪除", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "已刪除 1 個任務" })).toBeVisible();
  expect(await db.task.count({ where: { projectId: s.P } })).toBe(2);
});
