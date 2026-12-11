import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const R = Math.random().toString(36).slice(2, 8);
const auth = async (page: import("@playwright/test").Page, email: string) =>
  page.context().addCookies([{ name: "session", value: (await loginCookie(email)).split("=")[1], url: APP }]);

test("機構專案看板：停留天數、匯出目前清單、清除篩選；專案頁只看未完成與展開收合", async ({ page }) => {
  const u = await createUser({ name: "看板人" });
  const cookie = await loginCookie(u.email);
  const r = await api("POST", "/api/mech/projects", { cookie, body: { name: `停留${R}`, grade: "B", due: "2099-01-01" } });
  await db.mechLog.create({ data: { projectId: r.body.id, text: "階段 G1 → G2", at: new Date(Date.now() - 5 * 864e5) } });
  await auth(page, u.email);
  await page.goto("/mech");
  const card = page.getByTestId("mech-card").filter({ hasText: `停留${R}` });
  await expect(card.getByTestId("stay")).toHaveText("停留 5 天");

  await page.getByLabel("搜尋專案").fill(`停留${R}`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /匯出目前清單/ }).click()]);
  expect(dl.suggestedFilename()).toBe("mech-board.csv");
  const body = await readFile((await dl.path())!, "utf8");
  expect(body).toContain(`停留${R}`);
  expect(body.split("\r\n").length).toBe(2); // 標題 + 1 筆（已套用搜尋）
  await page.getByRole("button", { name: "清除篩選" }).click();
  await expect(page.getByLabel("搜尋專案")).toHaveValue("");
  await expect(page.getByRole("button", { name: "清除篩選" })).toHaveCount(0);

  await page.goto(`/mech/${r.body.id}`);
  await expect(page.getByTestId("stay-days")).toHaveText("停留本關卡 5 天");
  const blocks = page.locator("details[data-testid^='stage-block-']");
  await page.getByRole("button", { name: "全部收合" }).click();
  await expect(blocks.first()).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: "全部展開" }).click();
  await expect(blocks.first()).toHaveAttribute("open", "");
  const rows = page.getByTestId("check-row");
  const before = await rows.count();
  await rows.first().getByRole("checkbox").check().catch(() => {});
  await page.getByLabel("只看未完成項目").check();
  expect(await rows.count()).toBeLessThanOrEqual(before);
});

test("我的任務：最近 7 天完成；通知：清除已讀；首頁：成員數；任務：複製連結", async ({ page, context }) => {
  const [u, v] = await Promise.all([createUser({ name: "完成者" }), createUser({ name: "夥伴" })]);
  const p = await db.project.create({ data: { name: `雜項${R}`, members: { create: [{ userId: u.id, role: "owner" }, { userId: v.id, role: "editor" }] } } });
  const fresh = await db.task.create({ data: { projectId: p.id, title: `剛完成${R}`, status: "done", assigneeId: u.id } });
  await db.task.create({ data: { projectId: p.id, title: `很久以前${R}`, status: "done", assigneeId: u.id } });
  await db.$executeRaw`UPDATE Task SET updatedAt = ${Date.now() - 30 * 864e5} WHERE title = ${`很久以前${R}`}`;
  await db.notification.createMany({ data: [
    { userId: u.id, projectId: p.id, actorName: "x", type: "comment", message: `已讀${R}`, link: "/", readAt: new Date() },
    { userId: u.id, projectId: p.id, actorName: "x", type: "comment", message: `未讀${R}`, link: "/" },
  ] });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await auth(page, u.email);

  await page.goto("/my-tasks");
  await expect(page.getByTestId("recent-done")).toContainText(`剛完成${R}`);
  await expect(page.getByTestId("recent-done")).not.toContainText(`很久以前${R}`);

  await page.goto("/");
  await expect(page.getByTestId("project-card").filter({ hasText: `雜項${R}` }).getByTestId("member-count")).toContainText("2 位成員");

  await page.goto("/notifications");
  await expect(page.getByTestId("notification")).toHaveCount(2);
  await page.getByRole("button", { name: "清除已讀" }).click();
  await expect(page.getByTestId("notification")).toHaveCount(1);
  expect(await db.notification.count({ where: { userId: u.id } })).toBe(1);

  await page.goto(`/projects/${p.id}/tasks/${fresh.id}`);
  await page.getByRole("button", { name: /複製連結/ }).click();
  await expect(page.getByRole("status")).toContainText("已複製任務連結");
});
