import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openGroups } from "./helpers";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";

const today = () => todayIn("Asia/Taipei");
const runCron = async () => {
  const r = await fetch("http://localhost:3123/api/cron/due-reminders", { method: "POST", headers: { authorization: "Bearer test-cron-secret" } });
  expect(r.status).toBe(200);
  return r.json();
};

async function setup() {
  const [owner, editor, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "路人" })]);
  const mk = (name: string, extra: object = {}) =>
    db.project.create({ data: { name, ...extra, members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  return { owner, editor, mk, o: await loginCookie(owner.email), e: await loginCookie(editor.email), x: await loginCookie(outsider.email) };
}
const patch = (cookie: string, P: string, body: object) => api("PATCH", `/api/projects/${P}`, { cookie, body });

test("封存 API：只有擁有者；記下時間、重複封存維持原時間；取消封存清空；型別檢查", async () => {
  const s = await setup();
  const p = await s.mk("要封存的專案");
  expect((await patch(s.e, p.id, { archived: true })).status).toBe(403);
  expect((await patch(s.x, p.id, { archived: true })).status).toBe(404);
  expect((await patch(s.o, p.id, { archived: "yes" })).status).toBe(400);

  const first = (await patch(s.o, p.id, { archived: true })).body.archivedAt as string;
  expect(first).toBeTruthy();
  await new Promise((r) => setTimeout(r, 30));
  expect((await patch(s.o, p.id, { archived: true })).body.archivedAt).toBe(first); // 已經封存，時間不變
  expect((await patch(s.o, p.id, { name: "改名不影響封存" })).body.archivedAt).toBe(first);
  expect((await patch(s.o, p.id, { archived: false })).body.archivedAt).toBeNull();
});

test("封存後：不再發到期提醒、自動週報、風險提醒；取消封存後恢復；未封存的專案不受影響", async () => {
  const s = await setup();
  const due = parseDateOnly(addDays(today(), 0))!;
  const live = await s.mk("使用中", { weeklyReport: true, dailyRisk: true });
  const old = await s.mk("已封存", { weeklyReport: true, dailyRisk: true, archivedAt: new Date() });
  for (const p of [live, old]) await db.task.create({ data: { projectId: p.id, title: `任務-${p.name}`, assigneeId: s.editor.id, dueDate: due, priority: "high" } });

  await runCron();
  const notes = async (type: string, projectId: string) => db.notification.count({ where: { projectId, type } });
  expect(await notes("due_soon", live.id)).toBe(1);
  expect(await notes("due_soon", old.id)).toBe(0);
  expect(await db.projectReport.count({ where: { projectId: live.id, auto: true } })).toBeGreaterThanOrEqual(1);
  expect(await db.projectReport.count({ where: { projectId: old.id } })).toBe(0);

  // 取消封存 → 下次排程恢復
  await patch(s.o, old.id, { archived: false });
  await runCron();
  expect(await notes("due_soon", old.id)).toBe(1);
  expect(await db.projectReport.count({ where: { projectId: old.id, auto: true } })).toBeGreaterThanOrEqual(1);
});

test("首頁與我的任務：封存的專案收進「已封存」、不算進今天的提示與我的任務；專案頁有橫幅；資料仍可查看", async ({ page }) => {
  const s = await setup();
  const live = await s.mk("使用中專案");
  const old = await s.mk("舊專案", { archivedAt: new Date() });
  await db.task.create({ data: { projectId: old.id, title: "舊專案的逾期任務", assigneeId: s.owner.id, dueDate: parseDateOnly(addDays(today(), -3))! } });
  await db.task.create({ data: { projectId: live.id, title: "使用中的任務", assigneeId: s.owner.id } });

  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto("/");
  await openGroups(page);
  const main = page.getByRole("list").first();
  await expect(main.getByText("使用中專案")).toBeVisible();
  await expect(main.getByText("舊專案")).toHaveCount(0);
  await expect(page.getByTestId("today-summary")).toHaveCount(0); // 只有封存專案有逾期 → 不提示
  const archived = page.getByTestId("archived");
  await expect(archived).toContainText("已封存的專案（1）");
  await archived.locator("summary").click();
  await expect(archived.getByText("舊專案")).toBeVisible();

  await page.goto("/my-tasks");
  await expect(page.getByText("使用中的任務")).toBeVisible();
  await expect(page.getByText("舊專案的逾期任務")).toHaveCount(0);

  await page.goto(`/projects/${old.id}`);
  await expect(page.getByTestId("archived-banner")).toContainText("這個專案已封存");
  await expect(page.getByText("舊專案的逾期任務")).toBeVisible(); // 資料還在
});

test("瀏覽器：專案設定封存／取消封存", async ({ page }) => {
  const s = await setup();
  const p = await s.mk("設定頁封存");
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}/settings`);
  const sec = page.getByRole("region", { name: "封存專案" });
  await sec.getByRole("button", { name: "封存這個專案" }).click();
  await expect(sec.getByRole("heading", { name: "📦 這個專案已封存" })).toBeVisible();
  await expect.poll(async () => !!(await db.project.findUniqueOrThrow({ where: { id: p.id } })).archivedAt).toBe(true);
  await page.reload();
  await expect(page.getByRole("region", { name: "封存專案" }).getByRole("button", { name: "取消封存" })).toBeVisible();
  await page.getByRole("region", { name: "封存專案" }).getByRole("button", { name: "取消封存" }).click();
  await expect(page.getByRole("region", { name: "封存專案" }).getByRole("button", { name: "封存這個專案" })).toBeVisible();
  expect((await db.project.findUniqueOrThrow({ where: { id: p.id } })).archivedAt).toBeNull();
});
