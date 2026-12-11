import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openGroups } from "./helpers";

test("匯出 Markdown：依狀態分段、含檢查清單；格式驗證；非成員 404", async () => {
  const u = await createUser({ name: "匯出者" });
  const x = await createUser({ name: "路人" });
  const p = await db.project.create({ data: { name: "MD專案", description: "專案說明", members: { create: { userId: u.id, role: "owner" } } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "寫文件", priority: "high" } });
  await db.checklistItem.create({ data: { taskId: t.id, text: "第一步", done: true, position: 0 } });
  await db.task.create({ data: { projectId: p.id, title: "已做完", status: "done" } });
  const cookie = await loginCookie(u.email);
  const r = await fetch(`${APP}/api/projects/${p.id}/export?format=md`, { headers: { cookie } });
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/markdown");
  const md = await r.text();
  expect(md).toContain("# MD專案");
  expect(md).toContain("## 待辦（1）");
  expect(md).toContain("- [ ] 寫文件（優先 高）");
  expect(md).toContain("  - [x] 第一步");
  expect(md).toContain("- [x] 已做完");
  expect((await api("GET", `/api/projects/${p.id}/export?format=xml`, { cookie })).status).toBe(400);
  expect((await api("GET", `/api/projects/${p.id}/export?format=md`, { cookie: await loginCookie(x.email) })).status).toBe(404);
});

test("複製任務為 Markdown", async ({ page, context }) => {
  const u = await createUser({ name: "複製者" });
  const p = await db.project.create({ data: { name: "複製專案", members: { create: { userId: u.id, role: "owner" } } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "要複製", description: "內容" } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/tasks/${t.id}`);
  await page.getByTestId("copy-md").click();
  await expect(page.getByText("已複製成 Markdown")).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("## 要複製");
  expect(text).toContain("- 狀態：待辦");
  expect(text).toContain("內容");
});

test("我的任務可依專案篩選；首頁可排序", async ({ page }) => {
  const u = await createUser({ name: "多專案者" });
  const mk = async (name: string, taskTitle: string) => {
    const p = await db.project.create({ data: { name, members: { create: { userId: u.id, role: "owner" } } } });
    await db.task.create({ data: { projectId: p.id, title: taskTitle, assigneeId: u.id } });
    return p;
  };
  await mk("Alpha", "甲任務");
  const pb = await mk("Beta", "乙任務");
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);

  await page.goto("/my-tasks");
  await expect(page.getByText("甲任務")).toBeVisible();
  await page.getByLabel("專案篩選").selectOption(pb.id);
  await page.getByRole("button", { name: "套用" }).click();
  await expect(page.getByText("乙任務")).toBeVisible();
  await expect(page.getByText("甲任務")).toHaveCount(0);

  await page.goto("/");
  await openGroups(page);
  await expect(page.getByTestId("project-card").first()).toContainText("Beta");
  await page.goto("/?sort=name");
  await openGroups(page);
  await expect(page.getByTestId("project-card").first()).toContainText("Alpha"); // 預設是新的在前（Beta），名稱排序 Alpha 在前
  await expect(page.getByLabel("專案排序")).toHaveValue("name");
});
