import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { overdueDays } from "../src/lib/dates";

const dayAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

test("overdueDays：逾期幾天、沒逾期或已完成是 0", () => {
  expect(overdueDays("2026-01-10", "todo", "2026-01-13")).toBe(3);
  expect(overdueDays("2026-01-13", "todo", "2026-01-13")).toBe(0);
  expect(overdueDays("2026-01-10", "done", "2026-01-13")).toBe(0);
  expect(overdueDays(null, "todo", "2026-01-13")).toBe(0);
});

async function setup() {
  const u = await createUser({ name: "統計" });
  const p = await db.project.create({ data: { name: "統計專案", members: { create: { userId: u.id, role: "owner" } } } });
  const a = await db.label.create({ data: { projectId: p.id, name: "前端" } });
  const b = await db.label.create({ data: { projectId: p.id, name: "後端" } });
  const mk = (title: string, status: string, labels: string[], extra: object = {}) =>
    db.task.create({ data: { projectId: p.id, title, status, assigneeId: u.id, labels: { create: labels.map((labelId) => ({ labelId })) }, ...extra } });
  await mk("t1", "todo", [a.id, b.id], { dueDate: dayAgo(3) });
  await mk("t2", "in_progress", [a.id]);
  await mk("t3", "done", [b.id]); // 已完成不算
  await mk("t4", "todo", []);
  return { P: p.id, u, cookie: (await loginCookie(u.email)).split("=")[1] };
}

test("瀏覽器：卡片顯示逾期天數；儀表板標籤分佈只算未完成", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie, url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("overdue-days")).toHaveText(/逾期 [34] 天/); // 時區可能差一天
  await page.goto(`/projects/${s.P}/dashboard`);
  const rows = page.getByTestId("label-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("前端");
  await expect(rows.nth(0)).toContainText("2");
  await expect(rows.nth(1)).toContainText("後端");
  await expect(rows.nth(1)).toContainText("1");
});

test("我的任務可匯出 CSV：只含我負責、未完成的任務；未登入 401", async () => {
  const s = await setup();
  const url = `${APP}/api/account/my-tasks`;
  expect((await fetch(url)).status).toBe(401);
  const res = await fetch(url, { headers: { cookie: `session=${s.cookie}` } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/csv");
  const text = await res.text();
  expect(text).toContain("統計專案,t1,待辦");
  expect(text).toContain("t2");
  expect(text).not.toContain("t3");
});
