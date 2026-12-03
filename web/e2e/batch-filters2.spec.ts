import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { addDays, todayIn } from "../src/lib/dates";

const R = Math.random().toString(36).slice(2, 8);
const auth = async (page: import("@playwright/test").Page, email: string) =>
  page.context().addCookies([{ name: "session", value: (await loginCookie(email)).split("=")[1], url: APP }]);

test("我的任務：搜尋、優先級篩選、排序、預估工時合計", async ({ page }) => {
  const u = await createUser({ name: "忙人" });
  const p1 = await db.project.create({ data: { name: `B專案${R}`, members: { create: { userId: u.id, role: "owner" } } } });
  const p2 = await db.project.create({ data: { name: `A專案${R}`, members: { create: { userId: u.id, role: "owner" } } } });
  const mk = (projectId: string, title: string, priority: string, due: string | null, est: number | null) =>
    db.task.create({ data: { projectId, title: `${title}${R}`, priority, assigneeId: u.id, dueDate: due ? new Date(`${due}T00:00:00Z`) : null, estimateHours: est } });
  const day = (n: number) => addDays(todayIn("Asia/Taipei"), n);
  await mk(p1.id, "寫報告", "low", day(30), 2);
  await mk(p2.id, "修錯誤", "high", day(40), 3.5);
  await mk(p1.id, "開會", "medium", day(31), null);
  await auth(page, u.email);

  const titles = () => page.locator("li a span.font-medium").allTextContents();
  await page.goto("/my-tasks?sort=priority");
  expect((await titles()).map((t) => t.replace(R, ""))).toEqual(["修錯誤", "開會", "寫報告"]);
  await page.goto("/my-tasks?sort=project");
  expect((await titles())[0]).toContain("修錯誤"); // A 專案排最前
  await page.goto("/my-tasks?q=開會");
  expect(await titles()).toEqual([`開會${R}`]);
  await page.goto("/my-tasks?priority=low");
  expect(await titles()).toEqual([`寫報告${R}`]);
  await page.goto("/my-tasks");
  await expect(page.getByTestId("total-hours")).toHaveText("預估工時合計 5.5 小時");
  await page.getByLabel("搜尋任務").fill("修錯誤");
  await page.getByRole("button", { name: "套用" }).click();
  await expect(page).toHaveURL(/q=%E4%BF%AE%E9%8C%AF%E8%AA%A4/);
  await expect(page.getByTestId("total-hours")).toHaveText("預估工時合計 3.5 小時");
});

test("通知：只看未讀、依類型篩選", async ({ page }) => {
  const u = await createUser({ name: "收件人" });
  const proj = await db.project.create({ data: { name: "通知用", members: { create: { userId: u.id, role: "owner" } } } });
  await db.notification.createMany({ data: [
    { userId: u.id, projectId: proj.id, actorName: "某人", type: "comment", message: `留言通知${R}`, link: "/" },
    { userId: u.id, projectId: proj.id, actorName: "某人", type: "assigned", message: `指派通知${R}`, link: "/", readAt: new Date() },
  ] });
  await auth(page, u.email);
  await page.goto("/notifications");
  await expect(page.getByTestId("notification")).toHaveCount(2);
  await page.getByLabel("只看未讀").check();
  await expect(page.getByTestId("notification")).toHaveCount(1);
  await expect(page.getByTestId("notification")).toContainText(`留言通知${R}`);
  await page.getByLabel("只看未讀").uncheck();
  await page.getByLabel("通知類型").selectOption("assigned");
  await expect(page.getByTestId("notification")).toHaveCount(1);
  await expect(page.getByTestId("notification")).toContainText(`指派通知${R}`);
});

test("專案動態：只看留言、依成員篩選", async ({ page }) => {
  const [a, b] = await Promise.all([createUser({ name: `甲${R}` }), createUser({ name: `乙${R}` })]);
  const p = await db.project.create({ data: { name: "動態篩選", members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "editor" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "任務" } });
  await db.comment.create({ data: { taskId: t.id, authorId: a.id, body: "這是留言" } });
  await db.taskActivity.create({ data: { taskId: t.id, actorId: b.id, field: "priority", fromValue: "low", toValue: "high" } });
  await auth(page, a.email);
  const items = page.getByTestId("feed").getByRole("listitem");
  await page.goto(`/projects/${p.id}/activity`);
  await expect(items).toHaveCount(2);
  await page.goto(`/projects/${p.id}/activity?kind=comment`);
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("這是留言");
  await page.goto(`/projects/${p.id}/activity?kind=change`);
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("優先級");
  await page.goto(`/projects/${p.id}/activity?actor=${encodeURIComponent(`乙${R}`)}`);
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(`乙${R}`);
});

test("行事曆：只看我的、隱藏已完成，切換月份保留篩選", async ({ page }) => {
  const [a, b] = await Promise.all([createUser({ name: "我" }), createUser({ name: "他" })]);
  const p = await db.project.create({ data: { name: "行事曆篩選", members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "editor" }] } } });
  const due = new Date(`${todayIn("Asia/Taipei").slice(0, 8)}15T00:00:00Z`);
  const mk = (title: string, extra: object) => db.task.create({ data: { projectId: p.id, title, dueDate: due, ...extra } });
  await mk(`我的${R}`, { assigneeId: a.id });
  await mk(`他的${R}`, { assigneeId: b.id });
  await mk(`做完${R}`, { assigneeId: a.id, status: "done" });
  await auth(page, a.email);
  const link = (t: string) => page.getByRole("link", { name: `${t}${R}` });
  await page.goto(`/projects/${p.id}/calendar`);
  await expect(link("他的")).toBeVisible();
  await page.getByRole("link", { name: "只看我的" }).click();
  await expect(link("他的")).toHaveCount(0);
  await expect(link("我的")).toBeVisible();
  await page.getByRole("link", { name: "隱藏已完成" }).click();
  await expect(link("做完")).toHaveCount(0);
  await page.getByRole("link", { name: "下個月" }).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(page).toHaveURL(/hideDone=1/);
});
