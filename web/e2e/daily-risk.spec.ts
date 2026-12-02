import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, mockLog } from "./helpers";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";
import { parseRiskHour } from "../src/lib/riskHour";

// 測試設定（playwright.config.ts）：3123 這台 RISK_HOUR=0（隨時可檢查）；內建排程那台設為 off，避免搶著處理
const day = (n: number) => parseDateOnly(addDays(todayIn("Asia/Taipei"), n))!;
const runCron = async () => {
  const r = await fetch("http://localhost:3123/api/cron/due-reminders", { method: "POST", headers: { authorization: "Bearer test-cron-secret" } });
  expect(r.status).toBe(200);
  return (await r.json()).dailyRisks as { due: boolean; checked: number; alerted: number; failed: number };
};
const riskReqs = () => mockLog().filter((m) => m.reportReq && m.kind === "risk");

async function setup(name = "風險專案", dailyRisk = true) {
  const [owner, editor, viewer] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Eddie" }), createUser({ name: "Vivi" })]);
  const project = await db.project.create({
    data: {
      name,
      dailyRisk,
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v] = await Promise.all([owner, editor, viewer].map((u) => loginCookie(u.email)));
  const task = (title: string, extra: object = {}) => db.task.create({ data: { projectId: project.id, title, ...extra } });
  return { owner, editor, viewer, P: project.id, o, e, v, task };
}
const notes = async (cookie: string) =>
  ((await api("GET", "/api/notifications", { cookie })).body.items as { type: string; message: string; link: string }[])
    .filter((n) => n.type === "risk")
    .map(({ type, message, link }) => ({ type, message, link }));

test("RISK_HOUR 解析：off 關閉；0～23 的整數；沒設或不合法一律 9", () => {
  expect(parseRiskHour(undefined)).toBe(9);
  expect(parseRiskHour("")).toBe(9);
  expect(parseRiskHour("0")).toBe(0);
  expect(parseRiskHour(" 23 ")).toBe(23);
  expect(parseRiskHour("24")).toBe(9);
  expect(parseRiskHour("-1")).toBe(9);
  expect(parseRiskHour("9.5")).toBe(9);
  expect(parseRiskHour("abc")).toBe(9);
  expect(parseRiskHour("off")).toBeNull();
  expect(parseRiskHour("OFF")).toBeNull();
});

test.describe("每日風險提醒", () => {
  test("有風險：產生提醒報告並通知擁有者與編輯者（檢視者不通知）；同一天不重複", async () => {
    const s = await setup();
    await s.task("逾期的任務", { assigneeId: s.editor.id, dueDate: day(-2) });
    await s.task("明天到期還沒開始", { assigneeId: s.editor.id, dueDate: day(1) });
    await s.task("今天到期但已開始", { assigneeId: s.editor.id, dueDate: day(0), status: "in_progress" }); // 不算風險
    await s.task("沒人負責的高優先", { priority: "high" });
    await s.task("沒人負責但不是高優先"); // 不算風險

    const before = riskReqs().length;
    expect(await runCron()).toMatchObject({ due: true, checked: 1, alerted: 1, failed: 0 });

    const reports = await db.projectReport.findMany({ where: { projectId: s.P } });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ kind: "risk", auto: true, createdById: null });
    expect(reports[0].content).toContain("## 今日風險\n- 逾期 1 項");
    expect(reports[0].content).toContain("逾期的任務");

    const req = riskReqs().slice(before);
    expect(req).toHaveLength(1);
    expect(req[0]).toMatchObject({ model: "claude-sonnet-5-5", effort: "medium", fallbacks: "default", closeTags: 1 });

    const expected = {
      type: "risk",
      message: "專案「風險專案」今天有風險要處理：逾期 1 項、今明天到期還沒開始 1 項、沒人負責的高優先 1 項",
      link: `/projects/${s.P}/reports#${reports[0].id}`,
    };
    expect(await notes(s.o)).toEqual([expected]);
    expect(await notes(s.e)).toEqual([expected]);
    expect(await notes(s.v)).toEqual([]);

    // 同一天再跑：不會重複產生或通知
    expect(await runCron()).toMatchObject({ checked: 0, alerted: 0 });
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(1);
    expect(await notes(s.o)).toHaveLength(1);
  });

  test("沒有風險：什麼都不做、不呼叫 AI、當天不再檢查", async () => {
    const s = await setup("平安專案");
    await s.task("還很久", { assigneeId: s.editor.id, dueDate: day(20) });
    await s.task("已完成的逾期", { status: "done", dueDate: day(-3) });
    await s.task("下週到期還沒開始", { assigneeId: s.editor.id, dueDate: day(5) });
    await s.task("沒人負責的低優先", { priority: "low" });

    const before = riskReqs().length;
    expect(await runCron()).toMatchObject({ checked: 1, alerted: 0, failed: 0 });
    expect(riskReqs().length).toBe(before);
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(0);
    expect(await notes(s.o)).toEqual([]);
    expect(await runCron()).toMatchObject({ checked: 0 }); // 當天已檢查過
  });

  test("沒開啟的專案不處理", async () => {
    const s = await setup("沒開風險提醒", false);
    await s.task("逾期", { assigneeId: s.editor.id, dueDate: day(-1) });
    await runCron();
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(0);
    expect(await notes(s.o)).toEqual([]);
    expect(await db.jobRun.count({ where: { key: { startsWith: `daily-risk:${s.P}:` } } })).toBe(0);
  });

  test("AI 失敗：不存檔、釋放佔位，下次排程再試", async () => {
    const s = await setup("FAILREPORT 風險");
    await s.task("逾期", { assigneeId: s.editor.id, dueDate: day(-1) });
    expect(await runCron()).toMatchObject({ alerted: 0, failed: 1 });
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(0);
    expect(await db.jobRun.count({ where: { key: { startsWith: `daily-risk:${s.P}:` } } })).toBe(0);
    expect(await notes(s.o)).toEqual([]);

    await db.project.update({ where: { id: s.P }, data: { name: "修好了的專案" } });
    expect(await runCron()).toMatchObject({ alerted: 1, failed: 0 });
    expect(await db.projectReport.count({ where: { projectId: s.P, kind: "risk" } })).toBe(1);
  });

  test("已經不是成員的人不會收到通知", async () => {
    const s = await setup("成員變動專案");
    await s.task("逾期", { assigneeId: s.editor.id, dueDate: day(-1) });
    await db.projectMember.delete({ where: { projectId_userId: { projectId: s.P, userId: s.editor.id } } });
    await runCron();
    expect(await notes(s.o)).toHaveLength(1);
    expect(await notes(s.e)).toEqual([]);
  });
});

test.describe("開關與頁面", () => {
  test("擁有者可以開關每日風險提醒；其他人 403／404", async () => {
    const s = await setup("開關專案", false);
    const patch = (cookie: string, body: object) => api("PATCH", `/api/projects/${s.P}`, { cookie, body });
    expect((await patch(s.e, { dailyRisk: true })).status).toBe(403);
    expect((await patch(s.v, { dailyRisk: true })).status).toBe(403);
    expect((await patch(await loginCookie((await createUser()).email), { dailyRisk: true })).status).toBe(404);
    expect((await patch(s.o, { dailyRisk: "yes" })).status).toBe(400);
    expect((await patch(s.o, { dailyRisk: true })).body).toMatchObject({ id: s.P, dailyRisk: true, weeklyReport: false });
    expect((await patch(s.o, { dailyRisk: false })).body.dailyRisk).toBe(false);
  });

  test("瀏覽器：報告頁開關、提醒報告標示「風險提醒」、從通知點進來；其他成員只看到狀態", async ({ page, browser }) => {
    const s = await setup("瀏覽器風險專案", false);
    await s.task("逾期", { assigneeId: s.editor.id, dueDate: day(-2) });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
    await page.goto(`/projects/${s.P}/reports`);

    const box = page.getByRole("checkbox", { name: /每日風險提醒/ });
    await expect(box).not.toBeChecked();
    await box.check();
    await expect.poll(async () => (await db.project.findUniqueOrThrow({ where: { id: s.P } })).dailyRisk).toBe(true);

    await runCron();
    await page.goto("/notifications");
    await page.getByText("今天有風險要處理：逾期 1 項").click();
    const report = await db.projectReport.findFirstOrThrow({ where: { projectId: s.P, kind: "risk" } });
    await page.waitForURL(`**/projects/${s.P}/reports#${report.id}`);
    const opened = page.locator(`[id="${report.id}"]`);
    await expect(opened).toContainText("🚨 風險提醒");
    await expect(opened).toContainText("🕘 自動產生");
    await expect(opened.getByRole("heading", { name: "今日風險" })).toBeVisible();

    const ctx = await browser.newContext();
    await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
    const vp = await ctx.newPage();
    await vp.goto(`${APP}/projects/${s.P}/reports`);
    await expect(vp.getByTestId("risk-status")).toHaveText("每日風險提醒：已開啟（有風險才會通知擁有者與編輯者）");
    await expect(vp.getByRole("checkbox", { name: /每日風險提醒/ })).toHaveCount(0);
    await ctx.close();
    expect(errors).toEqual([]);
  });
});
