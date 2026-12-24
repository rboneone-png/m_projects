import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie, openGroups } from "./helpers";

test("首頁專案依產業分組：預設收合、可展開收合、顯示數量；沒指定的排最後；篩選只留符合的群組並展開", async ({ page, context }) => {
  const r = Math.random().toString(36).slice(2, 7);
  const [i1, i2] = [`車用${r}`, `醫材${r}`];
  const u = await createUser({ name: `分組${r}` });
  await db.industry.createMany({ data: [{ name: i1, position: 900 }, { name: i2, position: 901 }] });
  const mk = (name: string, industry = "") => db.project.create({ data: { name, industry, members: { create: { userId: u.id, role: "owner" } } } });
  await Promise.all([mk(`A車${r}`, i1), mk(`B車${r}`, i1), mk(`C醫${r}`, i2), mk(`D無${r}`), mk(`E無${r}`), mk(`F無${r}`)]);
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");

  const groups = page.getByTestId("industry-group");
  await expect(groups).toHaveCount(3);
  await expect(groups.locator("summary")).toHaveText([new RegExp(`${i1}.*2 個專案`), new RegExp(`${i2}.*1 個專案`), /未指定產業.*3 個專案/]);
  await expect(page.locator("[data-testid=industry-group][open]")).toHaveCount(0); // 預設收合
  await expect(page.getByTestId("project-card").first()).toBeHidden();

  // 展開／收合
  const g1 = groups.filter({ hasText: i1 });
  await g1.locator("summary").click();
  await expect(g1.getByTestId("project-card")).toHaveCount(2);
  await expect(g1.getByTestId("project-card").first()).toBeVisible();
  await expect(groups.filter({ hasText: i2 }).getByTestId("project-card").first()).toBeHidden();
  await g1.locator("summary").click();
  await expect(g1.getByTestId("project-card").first()).toBeHidden();

  // 篩選：6 個專案以上有篩選框 → 只留符合的群組並展開
  await page.getByLabel("篩選專案").fill(`C醫${r}`);
  await expect(page.locator('[data-testid="industry-group"]:not([hidden])')).toHaveCount(1);
  await expect(groups.filter({ hasText: i2 }).getByTestId("project-card").first()).toBeVisible();
  await page.getByLabel("篩選專案").fill("");
  await expect(page.locator('[data-testid="industry-group"]:not([hidden])')).toHaveCount(3);
  await expect(page.locator("[data-testid=industry-group][open]")).toHaveCount(0);

  await openGroups(page);
  await expect(page.locator('[data-testid="project-card"]:visible')).toHaveCount(6);
});

test("首頁產業群組的展開狀態會記住（重新整理後維持）", async ({ page, context }) => {
  const r = Math.random().toString(36).slice(2, 7);
  const [i1, i2] = [`記一${r}`, `記二${r}`];
  const u = await createUser({ name: `記住${r}` });
  await db.industry.createMany({ data: [{ name: i1, position: 910 }, { name: i2, position: 911 }] });
  await Promise.all([i1, i2].map((i, n) => db.project.create({ data: { name: `P${n}${r}`, industry: i, members: { create: { userId: u.id, role: "owner" } } } })));
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  const g1 = page.getByTestId("industry-group").filter({ hasText: i1 });
  const g2 = page.getByTestId("industry-group").filter({ hasText: i2 });
  await g1.locator("summary").click();
  await expect(g1).toHaveAttribute("open", "");
  await page.reload();
  await expect(g1).toHaveAttribute("open", "");
  await expect(g2).not.toHaveAttribute("open", "");
  await g1.locator("summary").click(); // 再收合 → 也要記住
  await page.reload();
  await expect(g1).not.toHaveAttribute("open", "");
});
