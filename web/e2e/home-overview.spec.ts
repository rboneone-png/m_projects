import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie, openGroups } from "./helpers";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";

const today = () => todayIn("Asia/Taipei");
const day = (n: number) => parseDateOnly(addDays(today(), n))!;

test("首頁：每個專案顯示進度條、逾期數、我負責的未完成數；上方提示我逾期與今天到期的任務", async ({ page }) => {
  const [me, other] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" })]);
  const p = await db.project.create({ data: { name: "有進度的專案", members: { create: [{ userId: me.id, role: "editor" }, { userId: other.id, role: "owner" }] } } });
  const empty = await db.project.create({ data: { name: "空專案", members: { create: [{ userId: me.id, role: "owner" }] } } });
  const hidden = await db.project.create({ data: { name: "看不到的專案", members: { create: [{ userId: other.id, role: "owner" }] } } });
  const mk = (extra: object, projectId = p.id) => db.task.create({ data: { projectId, title: "t", ...extra } });
  await mk({ status: "done" });
  await mk({ status: "done", assigneeId: me.id, dueDate: day(-3) }); // 完成了，就算過期也不算逾期
  await mk({ assigneeId: me.id, dueDate: day(-1) }); // 我的逾期
  await mk({ assigneeId: me.id, dueDate: day(0) }); // 我今天到期
  await mk({ assigneeId: other.id, dueDate: day(-2) }); // 別人的逾期（專案逾期 +1，但不是我的）
  await mk({ status: "in_progress" });
  await mk({}, hidden.id);

  await page.context().addCookies([{ name: "session", value: (await loginCookie(me.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  await openGroups(page);

  await expect(page.getByTestId("today-summary")).toHaveText("你負責的任務：1 個已逾期、1 個今天到期 → 查看我的任務");
  const card = page.getByRole("listitem").filter({ hasText: "有進度的專案" });
  await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33"); // 2 / 6
  await expect(card).toContainText("已完成 2/6（33%）");
  await expect(card).toContainText("6 個任務");
  await expect(card).toContainText("⚠️ 2 個逾期");
  await expect(card).toContainText("我負責 2 個未完成");
  await expect(page.getByText("看不到的專案")).toHaveCount(0);

  const emptyCard = page.getByRole("listitem").filter({ hasText: "空專案" });
  await expect(emptyCard).toContainText("0 個任務");
  await expect(emptyCard.getByRole("progressbar")).toHaveCount(0);

  await page.getByTestId("today-summary").click();
  await page.waitForURL("**/my-tasks");
  expect(empty.id).toBeTruthy();
});

test("首頁：沒有逾期或今天到期的任務就不顯示提示", async ({ page }) => {
  const me = await createUser({ name: "清閒" });
  const p = await db.project.create({ data: { name: "一切順利", members: { create: [{ userId: me.id, role: "owner" }] } } });
  await db.task.create({ data: { projectId: p.id, title: "明天才到期", assigneeId: me.id, dueDate: day(1) } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(me.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  await openGroups(page);
  await expect(page.getByRole("heading", { name: "我的專案" })).toBeVisible();
  await expect(page.getByTestId("today-summary")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
});
