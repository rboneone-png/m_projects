import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openProjectMenu } from "./helpers";
import { monthGrid, parseMonth, shiftMonth } from "../src/lib/calendar";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";

async function setup(titles = ["A", "B", "C"]) {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: { name: "排序行事曆", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const ids: string[] = [];
  for (const [i, title] of titles.entries()) {
    ids.push((await db.task.create({ data: { projectId: p.id, title, position: 1000 + i } })).id);
  }
  return { P: p.id, ids, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const order = async (P: string, status = "todo") =>
  (await db.task.findMany({ where: { projectId: P, status }, orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }] })).map((t) => t.title);
const move = (cookie: string, id: string, body: object) => api("POST", `/api/tasks/${id}/move`, { cookie, body });

test("月曆格子：週日開頭、補齊前後月份、月份加減", () => {
  expect(parseMonth("2027-03")).toBe("2027-03");
  expect(parseMonth("2027-13")).toBeNull();
  expect(parseMonth("x")).toBeNull();
  expect(shiftMonth("2027-12", 1)).toBe("2028-01");
  expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  const g = monthGrid("2027-02"); // 2027-02-01 是週一，28 天 → 5 列
  expect(g).toHaveLength(5);
  expect(g[0][0]).toEqual({ date: "2027-01-31", inMonth: false });
  expect(g[0][1]).toEqual({ date: "2027-02-01", inMonth: true });
  expect(g[4][6].date).toBe("2027-03-06");
  expect(monthGrid("2026-02")).toHaveLength(4); // 2026-02-01 週日、28 天 → 剛好 4 列
  expect(monthGrid("2027-05")).toHaveLength(6);
});

test.describe("看板排序 API", () => {
  test("插到某張卡片前面、放到最下面、同欄不留活動紀錄", async () => {
    const s = await setup();
    const [a, b, c] = s.ids;
    expect((await move(s.o, c, { status: "todo", beforeId: a })).status).toBe(200);
    expect(await order(s.P)).toEqual(["C", "A", "B"]);
    await move(s.o, c, { status: "todo" });
    expect(await order(s.P)).toEqual(["A", "B", "C"]);
    await move(s.o, a, { status: "todo", beforeId: c });
    expect(await order(s.P)).toEqual(["B", "A", "C"]);
    expect(await db.taskActivity.count({ where: { taskId: { in: [a, b, c] }, field: "status" } })).toBe(0);
  });

  test("換欄：記狀態活動、排在指定卡片前面；找不到的 beforeId 放最下面", async () => {
    const s = await setup(["A", "B", "C"]);
    const [a, b, c] = s.ids;
    await move(s.o, b, { status: "in_progress" });
    await move(s.o, c, { status: "in_progress", beforeId: b });
    expect(await order(s.P, "in_progress")).toEqual(["C", "B"]);
    expect(await order(s.P, "todo")).toEqual(["A"]);
    expect(await db.taskActivity.count({ where: { taskId: c, field: "status", toValue: "in_progress" } })).toBe(1);
    await move(s.o, a, { status: "in_progress", beforeId: "不存在" });
    expect(await order(s.P, "in_progress")).toEqual(["C", "B", "A"]);
  });

  test("排序相同（舊資料都是 0）也能正確插入；新任務排在最後", async () => {
    const s = await setup(["A", "B", "C"]);
    await db.task.updateMany({ where: { projectId: s.P }, data: { position: 0 } });
    await move(s.o, s.ids[2], { status: "todo", beforeId: s.ids[0] });
    expect(await order(s.P)).toEqual(["C", "A", "B"]);
    const r = await api("POST", "/api/tasks", { cookie: s.o, body: { projectId: s.P, title: "新的" } });
    expect(r.status).toBe(200);
    expect(await order(s.P)).toEqual(["C", "A", "B", "新的"]);
  });

  test("權限：檢視者 403、非成員 404；輸入錯誤 400", async () => {
    const s = await setup();
    expect((await move(s.v, s.ids[0], { status: "done" })).status).toBe(403);
    expect((await move(s.x, s.ids[0], { status: "done" })).status).toBe(404);
    expect((await move(s.o, s.ids[0], { status: "bad" })).status).toBe(400);
    expect((await move(s.o, s.ids[0], { status: "done", extra: 1 })).status).toBe(400);
    expect(await order(s.P)).toEqual(["A", "B", "C"]);
  });

  test("beforeId 是別的專案的任務：不會被當成位置", async () => {
    const s = await setup();
    const other = await setup(["X"]);
    await move(s.o, s.ids[0], { status: "todo", beforeId: other.ids[0] });
    expect(await order(s.P)).toEqual(["B", "C", "A"]);
    expect(await order(other.P)).toEqual(["X"]);
  });
});

test("瀏覽器：拖曳卡片到另一張前面；▲▼ 按鈕；檢視者看不到按鈕", async ({ page, browser }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  const titles = () => page.getByTestId("card").locator("a").allInnerTexts();
  expect(await titles()).toEqual(["A", "B", "C"]);

  await page.getByTestId("card").nth(2).dragTo(page.getByTestId("card").nth(0)); // C 拖到 A 前面
  await expect.poll(titles).toEqual(["C", "A", "B"]);
  expect(await order(s.P)).toEqual(["C", "A", "B"]);

  await page.getByRole("button", { name: "下移「C」" }).click();
  await expect.poll(titles).toEqual(["A", "C", "B"]);
  await page.getByRole("button", { name: "上移「B」" }).click();
  await expect.poll(titles).toEqual(["A", "B", "C"]);
  await expect(page.getByRole("button", { name: "上移「A」" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "下移「C」" })).toBeDisabled();

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const vp = await ctx.newPage();
  await vp.goto(`${APP}/projects/${s.P}`);
  await expect(vp.getByTestId("card")).toHaveCount(3);
  await expect(vp.getByRole("button", { name: /上移|下移/ })).toHaveCount(0);
  await ctx.close();
});

test("行事曆：任務出現在截止日、未排期清單、換月、權限", async ({ page }) => {
  const s = await setup(["有日期", "無日期", "已完成"]);
  const today = todayIn("Asia/Taipei");
  const mid = `${today.slice(0, 7)}-15`;
  await db.task.update({ where: { id: s.ids[0] }, data: { dueDate: parseDateOnly(mid)! } });
  await db.task.update({ where: { id: s.ids[2] }, data: { dueDate: parseDateOnly(mid)!, status: "done" } });
  const nextMonth = `${addDays(`${today.slice(0, 7)}-28`, 7).slice(0, 7)}`;
  await db.task.create({ data: { projectId: s.P, title: "次月任務", dueDate: parseDateOnly(`${nextMonth}-20`)! } });

  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await openProjectMenu(page);
  await page.locator("header").getByRole("link", { name: "🗓️ 行事曆" }).click();
  await page.waitForURL(`**/projects/${s.P}/calendar`);

  const day = page.locator(`[data-date="${mid}"]`);
  await expect(day.getByRole("link")).toHaveText(["有日期", "已完成"]);
  await expect(page.getByRole("region", { name: "未排期" }).getByRole("link")).toHaveText(["無日期"]);
  await expect(page.getByText("次月任務")).toHaveCount(0);

  await page.getByRole("link", { name: "下個月", exact: true }).click();
  await expect(page.locator(`[data-date="${nextMonth}-20"]`).getByRole("link")).toHaveText(["次月任務"]);
  await expect(page.getByTestId("month")).toHaveText(`${nextMonth.slice(0, 4)} 年 ${Number(nextMonth.slice(5))} 月`);
  await page.getByRole("link", { name: "今天" }).click();
  await expect(page.locator(`[data-date="${mid}"]`).getByRole("link", { name: "有日期" })).toBeVisible();

  await day.getByRole("link", { name: "有日期" }).click();
  await page.waitForURL(`**/projects/${s.P}/tasks/${s.ids[0]}`);

  expect((await fetch(`${APP}/projects/${s.P}/calendar`, { headers: { cookie: s.x }, redirect: "manual" })).status).toBe(404);
  // 亂填的月份回到本月，不會壞掉
  await page.goto(`/projects/${s.P}/calendar?m=abc`);
  await expect(page.getByTestId("month")).toHaveText(`${today.slice(0, 4)} 年 ${Number(today.slice(5, 7))} 月`);
});
