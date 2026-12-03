import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [me, other] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" })]);
  const p = await db.project.create({ data: { name: "看板UI", members: { create: [{ userId: me.id, role: "owner" }, { userId: other.id, role: "editor" }] } } });
  await db.task.create({ data: { projectId: p.id, title: "我的", assigneeId: me.id } });
  await db.task.create({ data: { projectId: p.id, title: "他的", assigneeId: other.id } });
  await db.task.create({ data: { projectId: p.id, title: "沒人", status: "in_progress" } });
  return { P: p.id, cookie: (await loginCookie(me.email)).split("=")[1] };
}

test("欄位可收合，重新整理後仍收合", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie, url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card").filter({ hasText: "我的" })).toBeVisible();
  await page.getByRole("button", { name: "收合待辦欄" }).click();
  await expect(page.getByTestId("card").filter({ hasText: "我的" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "展開待辦欄" })).toBeVisible();
  await expect(page.getByTestId("card").filter({ hasText: "我的" })).toBeHidden();
  await page.getByRole("button", { name: "展開待辦欄" }).click();
  await expect(page.getByTestId("card").filter({ hasText: "我的" })).toBeVisible();
});

test("「只看我的」切換；未指派提示可一鍵篩選", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie, url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card")).toHaveCount(3);
  await page.getByRole("button", { name: "👤 只看我的" }).click();
  await expect(page).toHaveURL(/who=me/);
  await expect(page.getByTestId("card")).toHaveCount(1);
  await page.getByRole("button", { name: "👤 只看我的" }).click();
  await expect(page.getByTestId("card")).toHaveCount(3);
  await expect(page.getByTestId("unassigned-chip")).toHaveText("未指派 1");
  await page.getByTestId("unassigned-chip").click();
  await expect(page).toHaveURL(/who=none/);
  await expect(page.getByTestId("card")).toHaveCount(1);
  await expect(page.getByTestId("card")).toContainText("沒人");
});
