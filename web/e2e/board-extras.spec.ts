import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

test("看板：完成欄收起超過 14 天前完成的任務，可展開；有篩選時不收", async ({ page }) => {
  const u = await createUser({ name: "整理者" });
  const p = await db.project.create({ data: { name: "收起舊完成", members: { create: { userId: u.id, role: "owner" } } } });
  const mk = async (title: string, status: string, days: number) => {
    const t = await db.task.create({ data: { projectId: p.id, title, status } });
    await db.$executeRaw`UPDATE Task SET updatedAt = ${ago(days).getTime()} WHERE id = ${t.id}`;
  };
  await mk("近完成", "done", 3);
  await mk("舊完成一", "done", 30);
  await mk("舊完成二", "done", 100);
  await mk("舊但未完成", "in_progress", 200);
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  const titles = () => page.getByTestId("card").locator("a.font-medium").allInnerTexts();
  expect(new Set(await titles())).toEqual(new Set(["近完成", "舊但未完成"]));
  await expect(page.getByTestId("show-old-done")).toContainText("另有 2 個超過 14 天前完成的已收起");

  await page.getByLabel("搜尋任務").fill("舊完成");
  await page.getByLabel("搜尋任務").press("Enter");
  await expect.poll(async () => (await titles()).sort()).toEqual(["舊完成一", "舊完成二"]);

  await page.getByRole("button", { name: "清除篩選" }).click();
  await page.getByTestId("show-old-done").click();
  await expect.poll(async () => (await titles()).length).toBe(4);
  await expect(page.getByTestId("show-old-done")).toHaveCount(0);
});

test("專案描述用 Markdown 顯示（清單、粗體；HTML 不執行）", async ({ page }) => {
  const u = await createUser({ name: "寫描述" });
  const p = await db.project.create({ data: { name: "描述專案", description: "**重點**\n\n- 第一\n- 第二\n\n<script>alert(1)</script>", members: { create: { userId: u.id, role: "owner" } } } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  const d = page.getByTestId("project-description");
  await expect(d.locator("strong")).toHaveText("重點");
  await expect(d.locator("li")).toHaveText(["第一", "第二"]);
  await expect(d.locator("script")).toHaveCount(0);
});
