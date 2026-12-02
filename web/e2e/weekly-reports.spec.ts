import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, mailsTo, waitForMail } from "./helpers";
import { localWeekdayHour, todayIn } from "../src/lib/dates";

// 測試設定（playwright.config.ts）：3123 這台 REPORT_WEEKDAY=daily、REPORT_HOUR=0；內建排程那台設為 off
const runCron = async () => {
  const r = await fetch("http://localhost:3123/api/cron/due-reminders", { method: "POST", headers: { authorization: "Bearer test-cron-secret" } });
  expect(r.status).toBe(200);
  return (await r.json()).weeklyReports as { due: boolean; generated: number; failed: number };
};

async function setup(name = "自動週報專案", weeklyReport = true) {
  const [owner, editor, viewer] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Eddie" }), createUser({ name: "Vivi" })]);
  const project = await db.project.create({
    data: {
      name,
      weeklyReport,
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v] = await Promise.all([owner, editor, viewer].map((u) => loginCookie(u.email)));
  return { owner, editor, viewer, P: project.id, o, e, v };
}

type N = { type: string; message: string; link: string };
const list = async (cookie: string) => (await api("GET", "/api/notifications", { cookie })).body.items as N[];

test("時區換算：星期與小時依設定的時區", () => {
  // 2026-11-29（週日）23:30 UTC ＝ 台北 2026-11-30（週一）07:30
  const t = new Date("2026-11-29T23:30:00Z");
  expect(localWeekdayHour("Asia/Taipei", t)).toEqual({ weekday: 1, hour: 7 });
  expect(todayIn("Asia/Taipei", t)).toBe("2026-11-30");
  expect(localWeekdayHour("UTC", t)).toEqual({ weekday: 0, hour: 23 });
  expect(localWeekdayHour("America/Los_Angeles", new Date("2026-11-30T08:00:00Z"))).toEqual({ weekday: 1, hour: 0 }); // 午夜是 0 不是 24
});

test.describe("每週自動週報", () => {
  test("開啟的專案：自動產生一份並通知所有成員（含 Email）；同一天不重複；沒開的專案不產生", async () => {
    const s = await setup();
    const off = await setup("沒開自動週報", false);
    await db.user.update({ where: { id: s.viewer.id }, data: { emailNotifications: true } });
    const t0 = Date.now();

    const r = await runCron();
    expect(r.due).toBe(true);
    const reports = await db.projectReport.findMany({ where: { projectId: s.P } });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ auto: true, createdById: null });
    expect(await db.projectReport.count({ where: { projectId: off.P } })).toBe(0);

    for (const c of [s.o, s.e, s.v]) {
      expect((await list(c))[0]).toMatchObject({
        type: "report",
        message: "專案「自動週報專案」的本週週報已產生",
        link: `/projects/${s.P}/reports#${reports[0].id}`,
      });
    }
    const m = await waitForMail(s.viewer.email, "[M Projects] 專案「自動週報專案」的本週週報已產生", t0);
    expect(m.text).toContain(`/projects/${s.P}/reports#${reports[0].id}`);

    await runCron();
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(1);
    expect((await list(s.o)).filter((n) => n.type === "report")).toHaveLength(1);
    expect(mailsTo(s.viewer.email).filter((x) => x.at >= t0)).toHaveLength(1);
  });

  test("AI 失敗：不存檔、釋放佔位，下次排程會再試", async () => {
    const s = await setup("FAILREPORT 自動");
    const r = await runCron();
    expect(r.failed).toBeGreaterThanOrEqual(1);
    expect(await db.projectReport.count({ where: { projectId: s.P } })).toBe(0);
    expect(await db.jobRun.count({ where: { key: { startsWith: `weekly-report:${s.P}:` } } })).toBe(0);

    await db.project.update({ where: { id: s.P }, data: { name: "已修好的專案" } });
    await runCron();
    expect(await db.projectReport.count({ where: { projectId: s.P, auto: true } })).toBe(1);
  });

  test("設定 API：只有擁有者能開關；欄位驗證", async () => {
    const s = await setup("設定測試", false);
    const patch = (cookie: string, body: object) => api("PATCH", `/api/projects/${s.P}`, { cookie, body });
    expect((await patch(s.e, { weeklyReport: true })).status).toBe(403);
    expect((await patch(s.o, { weeklyReport: "yes" })).status).toBe(400);
    expect((await patch(s.o, { weeklyReport: true, role: "x" })).status).toBe(400);
    const outsider = await loginCookie((await createUser()).email);
    expect((await patch(outsider, { weeklyReport: true })).status).toBe(404);

    const r = await patch(s.o, { weeklyReport: true });
    expect(r.body).toMatchObject({ id: s.P, weeklyReport: true });
  });
});

test("瀏覽器：擁有者開關自動週報；從通知點進來會展開那份週報；成員看得到狀態", async ({ page, browser }) => {
  const s = await setup("瀏覽器週報", false);
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/reports`);
  const toggle = page.getByRole("checkbox", { name: /自動週報：每天 0:00 後/ });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect.poll(async () => (await db.project.findUniqueOrThrow({ where: { id: s.P } })).weeklyReport).toBe(true);

  // 先手動產生一份，再讓排程產生自動的一份：從通知點進來應展開自動的那份
  await api("POST", `/api/projects/${s.P}/reports`, { cookie: s.e });
  await runCron();
  const auto = await db.projectReport.findFirstOrThrow({ where: { projectId: s.P, auto: true } });
  await db.projectReport.update({ where: { id: auto.id }, data: { createdAt: new Date(Date.now() - 60_000) } }); // 讓自動的那份不是最新

  await page.goto("/notifications");
  await page.getByText("專案「瀏覽器週報」的本週週報已產生").click();
  await page.waitForURL(`**/projects/${s.P}/reports#${auto.id}`);
  const opened = page.locator(`[id="${auto.id}"]`);
  await expect(opened.getByRole("button", { expanded: true })).toContainText("🕘 自動產生");
  await expect(page.getByRole("button", { expanded: true })).toHaveCount(1);

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  const ep = await ctx.newPage();
  await ep.goto(`${APP}/projects/${s.P}/reports`);
  await expect(ep.getByTestId("weekly-status")).toHaveText("自動週報：已開啟（每天 0:00 後（Asia/Taipei））");
  await expect(ep.getByRole("checkbox", { name: /自動週報/ })).toHaveCount(0);
  await ctx.close();
});
