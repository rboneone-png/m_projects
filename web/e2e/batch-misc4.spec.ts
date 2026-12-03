import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const R = Math.random().toString(36).slice(2, 8);
const auth = async (page: import("@playwright/test").Page, email: string) =>
  page.context().addCookies([{ name: "session", value: (await loginCookie(email)).split("=")[1], url: APP }]);

test("搜尋：狀態與專案篩選；任務詳情顯示建立時間；成員顯示未完成數", async ({ page }) => {
  const [me, other] = await Promise.all([createUser({ name: "搜尋者" }), createUser({ name: "夥伴" })]);
  const p1 = await db.project.create({ data: { name: `搜A${R}`, members: { create: [{ userId: me.id, role: "owner" }, { userId: other.id, role: "editor" }] } } });
  const p2 = await db.project.create({ data: { name: `搜B${R}`, members: { create: { userId: me.id, role: "owner" } } } });
  const key = `關鍵${R}`;
  const t1 = await db.task.create({ data: { projectId: p1.id, title: `${key}甲`, status: "todo", assigneeId: other.id } });
  await db.task.create({ data: { projectId: p1.id, title: `${key}乙`, status: "done", assigneeId: other.id } });
  await db.task.create({ data: { projectId: p2.id, title: `${key}丙`, status: "todo" } });
  await auth(page, me.email);
  const results = page.getByTestId("results").getByRole("listitem");

  await page.goto(`/search?q=${key}`);
  await expect(results).toHaveCount(3);
  await page.goto(`/search?q=${key}&status=done`);
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText(`${key}乙`);
  await page.goto(`/search?q=${key}&project=${p2.id}`);
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText(`${key}丙`);
  await page.goto(`/search?q=${key}&status=in_progress`);
  await expect(page.getByTestId("result-count")).toContainText("沒有符合篩選");
  await page.goto(`/search?q=${key}`);
  await page.getByLabel("狀態篩選").selectOption("todo");
  await page.getByRole("button", { name: "套用" }).click();
  await expect(results).toHaveCount(2);

  await page.goto(`/projects/${p1.id}/tasks/${t1.id}`);
  await expect(page.getByTestId("task-created")).toContainText("建立於");

  await page.goto(`/projects/${p1.id}`);
  // 夥伴 1 件（乙已完成不算）、搜尋者 0 件
  await expect(page.getByTestId("open-count")).toHaveCount(2);
  const texts = (await page.getByTestId("open-count").allTextContents()).map((t) => t.trim()).sort();
  expect(texts).toEqual(["· 0 件未完成", "· 1 件未完成"]);
});

test("工具頁：關鍵字搜尋", async ({ page }) => {
  const u = await createUser({ name: "工具人" });
  await auth(page, u.email);
  await page.goto("/tools");
  await expect(page.getByRole("link", { name: /彈簧計算/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /O型環設計/ })).toBeVisible();
  await page.getByLabel("搜尋工具").fill("彈簧");
  await page.getByRole("button", { name: "搜尋" }).click();
  await expect(page.getByRole("link", { name: /彈簧計算/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /O型環設計/ })).toHaveCount(0);
  await page.goto("/tools?q=不存在的工具");
  await expect(page.getByTestId("no-tools")).toBeVisible();
});

test("機構件：變更單篩選、人力負荷 CSV、總覽等級案數與逾期最久", async ({ page }) => {
  const u = await createUser({ name: "機構人" });
  const cookie = await loginCookie(u.email);
  const mk = (name: string, due: string, grade = "B") => api("POST", "/api/mech/projects", { cookie, body: { name: `${name}${R}`, grade, pm: `PM${R}`, owner: `PM${R}`, due } });
  const a = await mk("逾期案", "2019-01-01", "A");
  const b = await mk("正常案", "2099-01-01");
  const base = { by: "甲", ctype: "設計", reason: "r", days: 1, cost: 1, remold: "否" };
  const c1 = await api("POST", "/api/mech/changes", { cookie, body: { projectId: a.body.id, content: `孔位${R}`, ...base } });
  await api("POST", "/api/mech/changes", { cookie, body: { projectId: b.body.id, content: `材料${R}`, ...base } });
  await api("PATCH", `/api/mech/changes/${c1.body.id}`, { cookie, body: { status: "已核准" } });
  await auth(page, u.email);

  await page.goto("/mech/changes");
  const rows = page.getByTestId("change-row");
  await page.getByLabel("搜尋變更").fill(R);
  await expect(rows).toHaveCount(2);
  await page.getByLabel("狀態篩選").selectOption("已核准");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(`孔位${R}`);
  await page.getByLabel("狀態篩選").selectOption("");
  await page.getByLabel("專案篩選").selectOption(b.body.code);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(`材料${R}`);

  await page.goto("/mech/workload");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /匯出 CSV/ }).click()]);
  expect(dl.suggestedFilename()).toBe("mech-workload.csv");
  const csv = await readFile((await dl.path())!, "utf8");
  expect(csv).toContain("人員");
  expect(csv).toContain(`PM${R}`);

  await page.goto("/mech/overview");
  await expect(page.getByTestId("grade-counts")).toContainText("A 級");
  await expect(page.getByTestId("overdue-top")).toContainText(`逾期案${R}`);
});
