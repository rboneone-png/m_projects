import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

test("左側選單的機構專案：預設收合、可展開、點分頁換頁並標示目前頁、重新整理後記住展開", async ({ page, context }) => {
  const u = await createUser({ name: "側欄" });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  const side = page.locator("header");
  await expect(side.getByRole("button", { name: "展開機構專案選單" })).toBeVisible();
  await expect(side.getByRole("navigation", { name: "機構專案選單" })).toHaveCount(0);

  await side.getByRole("button", { name: "展開機構專案選單" }).click();
  const nav = side.getByRole("navigation", { name: "機構專案選單" });
  await expect(nav.getByRole("link")).toHaveText(["看板", "總覽", "甘特圖", "變更申請", "人力負荷", "RFQ評估", "匯入匯出", "設定"]);

  await nav.getByRole("link", { name: "變更申請" }).click();
  await expect(page).toHaveURL(/\/mech\/changes$/);
  await expect(nav.getByRole("link", { name: "變更申請" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main").getByRole("navigation", { name: "機構專案選單" })).toBeHidden(); // 頁內橫排分頁只給手機

  await page.reload();
  await expect(side.getByRole("button", { name: "收合機構專案選單" })).toBeVisible();
  await side.getByRole("button", { name: "收合機構專案選單" }).click();
  await expect(side.getByRole("navigation", { name: "機構專案選單" })).toHaveCount(0);
});

test("左側選單：M Projects 只是標題，「我的專案」是獨立項目並回到首頁", async ({ page, context }) => {
  const u = await createUser({ name: "側欄首頁" });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/settings");
  const side = page.locator("header");
  await expect(side.getByRole("link", { name: "M Projects" })).toHaveCount(0);
  await side.getByRole("link", { name: "我的專案" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "我的專案" })).toBeVisible();
});

test("左側「我的專案」底下是整合所有專案的功能：動態、行事曆、儀表板、週報、匯出入、備份", async ({ page, context }) => {
  const u = await createUser({ name: "整合" });
  const r = Math.random().toString(36).slice(2, 7);
  const [con, pm] = await Promise.all([createUser({ name: `接案${r}` }), createUser({ name: `經理${r}` })]);
  const [pa, pb] = await Promise.all([
    db.project.create({ data: { name: `甲${r}`, members: { create: [{ userId: u.id, role: "owner" }, { userId: con.id, role: "editor" }, { userId: pm.id, role: "viewer" }] } } }),
    db.project.create({ data: { name: `乙${r}`, members: { create: [{ userId: u.id, role: "owner" }] } } }),
  ]);
  const today = new Date();
  await db.task.create({ data: { projectId: pa.id, title: `甲任務${r}`, dueDate: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 15)) } });
  await db.task.create({ data: { projectId: pb.id, title: `乙任務${r}`, dueDate: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 16)) } });
  const other = await db.project.create({ data: { name: `外人專案${r}`, tasks: { create: { title: `外人任務${r}` } } } });
  const cookie = (await loginCookie(u.email)).split("=")[1];
  await context.addCookies([{ name: "session", value: cookie, url: APP }]);
  await page.goto("/");
  const nav = page.locator("header").getByRole("navigation", { name: "所有專案的功能" });
  await expect(nav.getByRole("link")).toHaveText(["📰 動態", "🗓️ 行事曆", "📈 儀表板", "📊 週報", "🧾 RFQ評估", "⬇️ 匯出 CSV", "⬆️ 匯入 CSV", "📝 匯出 Markdown", "💾 備份 JSON", "🛠️ 設定"]);

  await nav.getByRole("link", { name: "🗓️ 行事曆" }).click();
  await expect(page).toHaveURL(/\/all\/calendar$/);
  await expect(page.getByRole("link", { name: `[甲${r}] 甲任務${r}` })).toBeVisible();
  await expect(page.getByRole("link", { name: `[乙${r}] 乙任務${r}` })).toBeVisible();
  await expect(page.getByText(`外人任務${r}`)).toHaveCount(0);

  await nav.getByRole("link", { name: "📈 儀表板" }).click();
  await expect(page).toHaveURL(/\/all\/dashboard$/);
  await expect(page.getByRole("heading", { name: "📈 儀表板" })).toBeVisible();
  // 底部「人員與專案清單」預設收合；展開是「專案名稱／接案人員（編輯者）／PM（檢視者）」表格
  const roster = page.getByTestId("roster");
  const table = roster.getByRole("table", { name: "人員與專案清單" });
  await expect(table).toBeHidden();
  await roster.getByText("人員與專案清單").click();
  await expect(table.getByRole("columnheader")).toHaveText(["專案名稱", "接案人員", "PM"]);
  const rowA = table.getByRole("row").filter({ hasText: `甲${r}` });
  await expect(rowA.locator('[data-col="contractors"]')).toHaveText("接案" + r);
  await expect(rowA.locator('[data-col="pm"]')).toHaveText("經理" + r);
  await expect(table.getByRole("row").filter({ hasText: `乙${r}` }).locator('[data-col="pm"]')).toHaveText("—");
  await roster.getByText("人員與專案清單").click();
  await expect(table).toBeHidden();

  await nav.getByRole("link", { name: "📊 週報" }).click();
  await expect(page.getByRole("heading", { name: /週報（所有專案）/ })).toBeVisible();
  await expect(page.getByRole("link", { name: `甲${r}` })).toBeVisible();

  // 專案篩選：選單一專案就只看它（行事曆、匯出都跟著）
  await page.goto("/all/calendar");
  await page.getByLabel("專案篩選").selectOption(pb.id);
  await expect(page).toHaveURL(new RegExp(`project=${pb.id}`));
  await expect(page.getByRole("link", { name: `[乙${r}] 乙任務${r}` })).toBeVisible();
  await expect(page.getByRole("link", { name: `[甲${r}] 甲任務${r}` })).toHaveCount(0);
  await expect(page.locator("header").getByRole("link", { name: "⬇️ 匯出 CSV" })).toHaveAttribute("href", `/api/export?format=csv&project=${pb.id}`);
  await page.goto(`/all/dashboard?project=${pa.id}`);
  await expect(page.getByLabel("專案篩選")).toHaveValue(pa.id);
  await page.goto(`/all/activity?project=${other.id}`); // 不是自己的專案：忽略篩選，不會露出別人的資料
  await expect(page.getByLabel("專案篩選")).toHaveValue("");

  // 匯出：只含自己參與的專案
  const cj = `session=${cookie}`;
  const csv = await (await fetch(`${APP}/api/export?format=csv`, { headers: { cookie: cj } })).text();
  expect(csv).toContain(`甲任務${r}`);
  expect(csv).toContain(`乙任務${r}`);
  expect(csv).not.toContain(`外人任務${r}`);
  expect(csv.split("\n")[0]).toContain("專案");
  const json = JSON.parse(await (await fetch(`${APP}/api/export?format=json`, { headers: { cookie: cj } })).text());
  expect(json.projects.map((p: { project: { name: string } }) => p.project.name).sort()).toEqual([`乙${r}`, `甲${r}`].sort());
  const md = await (await fetch(`${APP}/api/export?format=md`, { headers: { cookie: cj } })).text();
  expect(md).toContain(`# 甲${r}`);
  const only = await (await fetch(`${APP}/api/export?format=csv&project=${pb.id}`, { headers: { cookie: cj } })).text();
  expect(only).toContain(`乙任務${r}`);
  expect(only).not.toContain(`甲任務${r}`);
  expect((await fetch(`${APP}/api/export?format=csv&project=${other.id}`, { headers: { cookie: cj } })).status).toBe(200);
  expect(await (await fetch(`${APP}/api/export?format=csv&project=${other.id}`, { headers: { cookie: cj } })).text()).not.toContain(`外人任務${r}`);
  expect((await fetch(`${APP}/api/export?format=csv`)).status).toBe(401);
  void other;

  // 匯入：先選專案
  await nav.getByRole("link", { name: "⬆️ 匯入 CSV" }).click();
  await expect(page.getByTestId("import-projects")).toContainText(`甲${r}`);
  await expect(page.getByTestId("import-projects")).not.toContainText(`外人專案${r}`);

  // 手機寬度沒有側欄：專案頁維持單一專案的按鈕
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/projects/${pa.id}`);
  await expect(page.getByRole("link", { name: "📰 動態" })).toBeVisible();
});
