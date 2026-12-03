import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { todayIn } from "../src/lib/dates";

const TZ = "Asia/Taipei";
const day = (n: number) => new Date(Date.parse(todayIn(TZ)) + n * 86_400_000);

async function setup() {
  const [me, other] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" })]);
  const p = await db.project.create({ data: { name: "首頁專案", members: { create: [{ userId: me.id, role: "owner" }, { userId: other.id, role: "editor" }] } } });
  const mk = (title: string, extra: object = {}) => db.task.create({ data: { projectId: p.id, title, ...extra } });
  await mk("逾期的", { assigneeId: me.id, dueDate: day(-2) });
  await mk("今天的", { assigneeId: me.id, dueDate: day(0) });
  await mk("明天的", { assigneeId: me.id, dueDate: day(1) });
  const watched = await mk("我在看的", { assigneeId: other.id });
  await db.taskWatch.create({ data: { taskId: watched.id, userId: me.id } });
  const done = await mk("看過的完成", { assigneeId: other.id, status: "done" });
  await db.taskWatch.create({ data: { taskId: done.id, userId: me.id } });
  return { P: p.id, me, cookie: (await loginCookie(me.email)).split("=")[1] };
}

test("首頁顯示最近更新；導覽列逾期徽章；我的任務有「我關注的」", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie, url: APP }]);
  await page.goto("/");
  await expect(page.getByTestId("last-active")).toContainText("最近更新");
  await expect(page.getByTestId("overdue-badge")).toHaveText("1");
  await page.goto("/my-tasks");
  const w = page.getByTestId("watching");
  await expect(w).toContainText("我在看的");
  await expect(w).not.toContainText("看過的完成"); // 已完成不列
  await expect(w).not.toContainText("逾期的"); // 我負責的在上方，不重複
});

test("看板篩選「今天到期」", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie, url: APP }]);
  await page.goto(`/projects/${s.P}?due=today`);
  await expect(page.getByTestId("card")).toHaveCount(1);
  await expect(page.getByTestId("card")).toContainText("今天的");
  await expect(page.getByLabel("截止日")).toHaveValue("today");
});

test("沒有逾期任務時沒有徽章", async ({ page }) => {
  const u = await createUser({ name: "乾淨" });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  await expect(page.getByTestId("overdue-badge")).toHaveCount(0);
});
