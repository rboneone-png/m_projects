import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openProjectMenu } from "./helpers";
import { addDays, localWeekdayHour, parseDateOnly, todayIn } from "../src/lib/dates";

const TZ = "Asia/Taipei";
const DAY = 86_400_000;
const today = () => todayIn(TZ);
const day = (n: number) => parseDateOnly(addDays(today(), n))!;
/** 這週一（台北時間） */
const monday = () => addDays(today(), -((localWeekdayHour(TZ).weekday + 6) % 7));

async function setup() {
  const [owner, ann, bob, outsider] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Ann" }),
    createUser({ name: "Bob" }),
    createUser({ name: "路人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "儀表板專案",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: ann.id, role: "editor" }, { userId: bob.id, role: "viewer" }] },
    },
  });
  const P = project.id;
  const mk = (title: string, extra: object = {}) => db.task.create({ data: { projectId: P, title, ...extra } });
  // 未完成：Ann 3 個（其中 2 個逾期）、Bob 1 個、未指派 1 個
  await mk("A1", { assigneeId: ann.id, dueDate: day(-2) });
  await mk("A2", { assigneeId: ann.id, dueDate: day(-1), status: "in_progress" });
  await mk("A3", { assigneeId: ann.id, dueDate: day(5) });
  await mk("B1", { assigneeId: bob.id, status: "in_progress" });
  await mk("U1");
  // 完成：本週 2 個、3 週前 1 個（同一週被標完成兩次只算一次）、很久以前 1 個（超出 8 週）
  const done = async (title: string, at: Date[]) => {
    const t = await mk(title, { status: "done" });
    for (const createdAt of at) await db.taskActivity.create({ data: { taskId: t.id, field: "status", fromValue: "todo", toValue: "done", createdAt } });
  };
  const mon = parseDateOnly(monday())!.getTime();
  await done("D1", [new Date()]);
  await done("D2", [new Date()]);
  await done("D3", [new Date(mon - 20 * DAY + 3_600_000 * 6), new Date(mon - 20 * DAY + 3_600_000 * 8)]);
  await done("D4", [new Date(Date.now() - 100 * DAY)]);
  // 曾被標完成又重開：歷史週數會算，但「最近 7 天完成」不算
  const reopened = await mk("R1", { status: "todo" });
  await db.taskActivity.create({ data: { taskId: reopened.id, field: "status", fromValue: "todo", toValue: "done", createdAt: new Date() } });
  return { P, owner: await loginCookie(owner.email), viewer: await loginCookie(bob.email), outsider: await loginCookie(outsider.email) };
}

test("儀表板：數字、狀態長條、每週完成、成員工作量、表格檢視；成員可看、非成員 404", async ({ page }, info) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "session", value: s.viewer.split("=")[1], url: APP }]);
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto(`/projects/${s.P}`);
  await openProjectMenu(page);
  await page.locator("header").getByRole("link", { name: "📈 儀表板" }).click();
  await page.waitForURL(`**/projects/${s.P}/dashboard`);

  // 數字：共 10 個任務（未完成 6＝A1 A2 A3 B1 U1 R1、完成 4）
  await expect(page.getByTestId("tile")).toHaveText(["未完成6", "最近 7 天完成2", "已逾期⚠️2", "完成率40%4 / 10", /^平均完成耗時/]);

  // 任務狀態：待辦 4（A1 A3 U1 R1）、進行中 2、完成 4，長條寬度依比例
  const legend = page.getByRole("region", { name: "任務狀態" }).getByRole("list", { name: "圖例" });
  await expect(legend).toHaveText(/待辦4.*進行中2.*完成4/);
  const w = async (k: string) => (await page.getByTestId(`status-${k}`).boundingBox())!.width;
  expect(Math.abs((await w("todo")) - (await w("done")))).toBeLessThan(2);
  expect((await w("todo")) / (await w("in_progress"))).toBeCloseTo(2, 0);

  // 提示：滑過色塊顯示數字
  await page.getByTestId("status-in_progress").hover();
  await expect(page.getByRole("tooltip")).toHaveText("進行中：2 個（20%）");

  // 每週完成：8 週，本週 3（D1 D2 R1，R1 雖然重開但這週確實被標完成過）、3 週前 1（重複標記只算一次）
  const weeks = page.getByTestId("week");
  await expect(weeks).toHaveCount(8);
  await page.mouse.move(0, 0); // 移開滑鼠，前一個提示消失
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await weeks.nth(7).locator("[tabindex]").first().focus();
  await expect(page.getByRole("tooltip")).toHaveText(`${monday()} 起的一週：完成 3 個`);
  const weekly = page.getByRole("region", { name: "每週完成任務數" });
  await weekly.getByText("以表格檢視").click();
  const rows = weekly.locator("tbody tr");
  await expect(rows).toHaveCount(8);
  await expect(rows.nth(7)).toHaveText(`${monday()} 起3`);
  await expect(rows.nth(4)).toHaveText(`${addDays(monday(), -21)} 起1`);
  for (const i of [0, 1, 2, 3, 5, 6]) await expect(rows.nth(i)).toHaveText(/起0$/);

  // 工作量：依數量排序，未指派放最後
  await expect(page.getByTestId("workload-row")).toHaveText(["Ann3（逾期 2）", "Bob1", "未指派2"]);
  // 長條長度與數量成正比
  const bars = page.getByTestId("workload-bar");
  const bw = async (i: number) => (await bars.nth(i).boundingBox())!.width;
  expect((await bw(0)) / (await bw(1))).toBeCloseTo(3, 1);
  expect((await bw(2)) / (await bw(1))).toBeCloseTo(2, 1);

  await page.screenshot({ path: info.outputPath("dashboard.png"), fullPage: true });
  expect(errors).toEqual([]);

  // 非成員 404
  const r = await fetch(`${APP}/projects/${s.P}/dashboard`, { headers: { cookie: s.outsider }, redirect: "manual" });
  expect(r.status).toBe(404);
});

test("沒有任務的專案：顯示空狀態", async ({ page }) => {
  const u = await createUser({ name: "新人" });
  const P = (await api("POST", "/api/projects", { cookie: await loginCookie(u.email), body: { name: "空專案" } })).body.id as string;
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${P}/dashboard`);
  await expect(page.getByText("還沒有任務")).toBeVisible();
  await expect(page.getByText("目前沒有未完成的任務")).toBeVisible();
  await expect(page.getByTestId("tile").last()).toHaveText("完成率0%0 / 0");
});
