import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { addMonths, nextDueDate } from "../src/lib/recurrence";
import { addDays, parseDateOnly, toDateOnly, todayIn } from "../src/lib/dates";

const today = () => todayIn("Asia/Taipei");

test("日期計算：每天／每週／每月、月底、跳過已錯過的週期", () => {
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2028-01-31", 1)).toBe("2028-02-29"); // 閏年
  expect(addMonths("2027-12-15", 1)).toBe("2028-01-15");
  expect(addMonths("2027-01-31", 2)).toBe("2027-03-31"); // 不會因為 2 月被截短而漂移
  expect(nextDueDate("2027-03-10", "daily", "2027-03-01")).toBe("2027-03-11");
  expect(nextDueDate("2027-03-10", "weekly", "2027-03-01")).toBe("2027-03-17");
  expect(nextDueDate("2027-01-31", "monthly", "2027-01-01")).toBe("2027-02-28");
  // 很晚才完成：跳過已經錯過的週期，下一次不會落在過去
  expect(nextDueDate("2027-03-01", "daily", "2027-03-10")).toBe("2027-03-10");
  expect(nextDueDate("2027-03-01", "weekly", "2027-03-20")).toBe("2027-03-22");
  expect(nextDueDate("2027-01-15", "monthly", "2027-04-20")).toBe("2027-05-15");
});

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "重複專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] } } });
  return { owner, P: p.id, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const patch = (cookie: string, id: string, body: object) => api("PATCH", `/api/tasks/${id}`, { cookie, body });

test.describe("重複任務 API", () => {
  test("完成每週任務 → 自動建立下一次：截止日 +7、複製欄位與檢查清單（未勾選）、不複製留言", async () => {
    const s = await setup();
    const due = addDays(today(), 3);
    const t = await db.task.create({
      data: { projectId: s.P, title: "每週例會", description: "議程", priority: "high", assigneeId: s.owner.id, dueDate: parseDateOnly(due)!, repeat: "weekly" },
    });
    await db.checklistItem.createMany({ data: [{ taskId: t.id, text: "訂會議室", done: true, position: 0 }, { taskId: t.id, text: "寄議程", position: 1 }] });
    await db.comment.create({ data: { taskId: t.id, authorId: s.owner.id, body: "舊留言" } });

    expect((await patch(s.o, t.id, { status: "done" })).status).toBe(200);
    const next = await db.task.findFirstOrThrow({ where: { repeatedFrom: { sourceId: t.id } }, include: { checklist: { orderBy: { position: "asc" } }, comments: true, activities: true } });
    expect(next).toMatchObject({ title: "每週例會", description: "議程", priority: "high", assigneeId: s.owner.id, status: "todo", repeat: "weekly", projectId: s.P });
    expect(toDateOnly(next.dueDate!)).toBe(addDays(due, 7));
    expect(next.checklist.map((c) => [c.text, c.done])).toEqual([["訂會議室", false], ["寄議程", false]]);
    expect(next.comments).toHaveLength(0);
    expect(next.activities).toMatchObject([{ field: "created", fromValue: "repeat" }]);
    expect((await db.task.findUniqueOrThrow({ where: { id: t.id } })).status).toBe("done");
  });

  test("同一個任務只產生一次：重新開啟再完成不會重複；改成不重複就不產生", async () => {
    const s = await setup();
    const t = await db.task.create({ data: { projectId: s.P, title: "每天", repeat: "daily", dueDate: parseDateOnly(today())! } });
    await patch(s.o, t.id, { status: "done" });
    await patch(s.o, t.id, { status: "todo" });
    await patch(s.o, t.id, { status: "done" });
    expect(await db.task.count({ where: { repeatedFrom: { sourceId: t.id } } })).toBe(1);

    const once = await db.task.create({ data: { projectId: s.P, title: "一次性" } });
    await patch(s.o, once.id, { status: "done" });
    expect(await db.task.count({ where: { repeatedFrom: { sourceId: once.id } } })).toBe(0);
    const off = await db.task.create({ data: { projectId: s.P, title: "取消重複", repeat: "daily" } });
    await patch(s.o, off.id, { repeat: "none", status: "done" });
    expect(await db.task.count({ where: { repeatedFrom: { sourceId: off.id } } })).toBe(0);
  });

  test("沒有截止日：從今天算起；每月月底不漂移；很晚才完成會跳過錯過的週期", async () => {
    const s = await setup();
    const a = await db.task.create({ data: { projectId: s.P, title: "無截止日", repeat: "daily" } });
    await patch(s.o, a.id, { status: "done" });
    expect(toDateOnly((await db.task.findFirstOrThrow({ where: { repeatedFrom: { sourceId: a.id } } })).dueDate!)).toBe(addDays(today(), 1));

    const late = await db.task.create({ data: { projectId: s.P, title: "逾期很久", repeat: "weekly", dueDate: parseDateOnly(addDays(today(), -20))! } });
    await patch(s.o, late.id, { status: "done" });
    const d = toDateOnly((await db.task.findFirstOrThrow({ where: { repeatedFrom: { sourceId: late.id } } })).dueDate!);
    expect(d >= today()).toBe(true);
    expect(d <= addDays(today(), 7)).toBe(true);
  });

  test("設定重複：記活動；檢視者 403；值不合法 400；任務刪除不影響已產生的下一次", async () => {
    const s = await setup();
    const t = await db.task.create({ data: { projectId: s.P, title: "設定", dueDate: parseDateOnly(today())! } });
    expect((await patch(s.v, t.id, { repeat: "daily" })).status).toBe(403);
    expect((await patch(s.x, t.id, { repeat: "daily" })).status).toBe(404);
    expect((await patch(s.o, t.id, { repeat: "yearly" })).status).toBe(400);
    expect((await patch(s.o, t.id, { repeat: "monthly" })).body).toMatchObject({ repeat: "monthly" });
    expect(await db.taskActivity.findFirst({ where: { taskId: t.id, field: "repeat" } })).toMatchObject({ fromValue: "none", toValue: "monthly" });

    await patch(s.o, t.id, { status: "done" });
    const next = await db.task.findFirstOrThrow({ where: { repeatedFrom: { sourceId: t.id } } });
    await api("DELETE", `/api/tasks/${t.id}`, { cookie: s.o });
    expect(await db.task.findUnique({ where: { id: next.id } })).not.toBeNull();
  });
});

test("瀏覽器：設定重複 → 看板顯示 🔁 → 拖到完成 → 出現下一次", async ({ page }) => {
  const s = await setup();
  const t = await db.task.create({ data: { projectId: s.P, title: "每日站會", dueDate: parseDateOnly(today())! } });
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${t.id}`);
  await page.getByLabel("重複").selectOption("daily");
  await expect(page.getByText("標成「完成」時，會自動建立下一次")).toBeVisible();
  await expect.poll(async () => (await db.task.findUniqueOrThrow({ where: { id: t.id } })).repeat).toBe("daily");
  await expect(page.getByText("把重複設定從「不重複」改成「每天」")).toBeVisible();

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card-repeat")).toHaveCount(1);
  await page.getByRole("combobox", { name: "狀態" }).count(); // 看板沒有狀態下拉，改用拖曳
  const col = page.locator("h2", { hasText: "完成" }).locator("..");
  await page.getByTestId("card").first().dragTo(col);
  await expect(page.getByTestId("card")).toHaveCount(2);
  await expect(page.getByTestId("card-repeat")).toHaveCount(2);
});
