import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

test("儀表板：平均完成耗時與本週完成（每人）", async ({ page }) => {
  const [a, b] = await Promise.all([createUser({ name: "阿甲" }), createUser({ name: "阿乙" })]);
  const p = await db.project.create({ data: { name: "耗時專案", members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "editor" }] } } });
  const DAY = 86_400_000;
  const mk = async (title: string, createdDaysAgo: number, doneDaysAgo: number, actor: string) => {
    const t = await db.task.create({ data: { projectId: p.id, title, status: "done", createdAt: new Date(Date.now() - createdDaysAgo * DAY) } });
    await db.taskActivity.create({ data: { taskId: t.id, actorId: actor, field: "status", fromValue: "todo", toValue: "done", createdAt: new Date(Date.now() - doneDaysAgo * DAY) } });
  };
  await mk("快", 4, 2, a.id); // 耗時 2 天
  await mk("慢", 8, 2, a.id); // 耗時 6 天
  await mk("舊", 20, 12, b.id); // 耗時 8 天，但不是最近 7 天完成
  await page.context().addCookies([{ name: "session", value: (await loginCookie(a.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/dashboard`);
  await expect(page.getByTestId("tile").filter({ hasText: "平均完成耗時" })).toContainText("5.3 天"); // (2+6+8)/3
  const rows = page.getByTestId("done-member-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("阿甲");
  await expect(rows.first()).toContainText("2");
});

test("任務詳情：同一欄的上一個／下一個", async ({ page }) => {
  const u = await createUser({ name: "導覽者" });
  const p = await db.project.create({ data: { name: "導覽專案", members: { create: { userId: u.id, role: "owner" } } } });
  const base = Date.now() - 100_000;
  const mk = (title: string, i: number, status = "todo") => db.task.create({ data: { projectId: p.id, title, status, createdAt: new Date(base + i * 1000) } });
  const t1 = await mk("第一", 0);
  const t2 = await mk("第二", 1);
  await mk("別欄", 2, "done");
  const t3 = await mk("第三", 3);
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t2.id}`);
  await page.getByTestId("task-nav").getByRole("link", { name: "下一個 ▶" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${t3.id}$`)); // 跳過別欄的任務
  await expect(page.getByTestId("task-nav").getByRole("link", { name: "下一個 ▶" })).toHaveCount(0);
  await page.getByTestId("task-nav").getByRole("link", { name: "◀ 上一個" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${t2.id}$`)); // 等第一次換頁完成再點第二次
  await page.getByTestId("task-nav").getByRole("link", { name: "◀ 上一個" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${t1.id}$`));
});
