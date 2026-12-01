import { expect, test } from "@playwright/test";
import { api, createUser, db, loginCookie, mailsTo, sleep, waitForMail } from "./helpers";
import { addDays, parseDateOnly, todayIn } from "../src/lib/dates";

// 與 playwright.config.ts 的設定一致
const SECRET = "test-cron-secret";
const run = (auth?: string) =>
  fetch("http://localhost:3123/api/cron/due-reminders", { method: "POST", headers: auth ? { authorization: auth } : {} });

const today = () => todayIn("Asia/Taipei");
const day = (offset: number) => parseDateOnly(addDays(today(), offset))!;

async function setup() {
  const [owner, bob, carol] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Bob" }), createUser({ name: "Carol" })]);
  const project = await db.project.create({
    data: {
      name: "提醒測試專案",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: bob.id, role: "editor" }, { userId: carol.id, role: "editor" }] },
    },
  });
  const task = (title: string, dueOffset: number | null, extra: object = {}) =>
    db.task.create({
      data: { projectId: project.id, title, assigneeId: bob.id, dueDate: dueOffset === null ? null : day(dueOffset), ...extra },
    });
  return { owner, bob, carol, P: project.id, task, b: await loginCookie(bob.email), c: await loginCookie(carol.email) };
}

type N = { type: string; message: string; link: string };
const list = async (cookie: string) => (await api("GET", "/api/notifications", { cookie })).body.items as N[];
const messages = async (cookie: string) => (await list(cookie)).map((n) => n.message).sort();

test.describe("截止日提醒（排程端點）", () => {
  test("沒帶或帶錯密鑰：401", async () => {
    expect((await run()).status).toBe(401);
    expect((await run("Bearer wrong")).status).toBe(401);
    expect((await run(SECRET)).status).toBe(401); // 少了 Bearer
  });

  test("通知負責人：今天／明天到期、近期逾期；其他情況不通知；重複執行不重複通知", async () => {
    const s = await setup();
    const t = {
      today: await s.task("今天到期", 0),
      tomorrow: await s.task("明天到期", 1),
      later: await s.task("後天到期", 2),
      overdue: await s.task("昨天到期", -1),
      ancient: await s.task("十天前到期", -10),
      done: await s.task("已完成", 1, { status: "done" }),
      noAssignee: await s.task("沒人負責", 1, { assigneeId: null }),
      noDue: await s.task("沒有截止日", null),
    };

    const r = await run(`Bearer ${SECRET}`);
    expect(r.status).toBe(200);
    expect((await r.json()).today).toBe(today());

    const d = (n: number) => addDays(today(), n);
    expect(await messages(s.b)).toEqual(
      [
        `你負責的任務「今天到期」今天（${d(0)}）到期`,
        `你負責的任務「明天到期」明天（${d(1)}）到期`,
        `你負責的任務「昨天到期」已逾期（截止日 ${d(-1)}）`,
      ].sort(),
    );
    const items = await list(s.b);
    expect(items.find((n) => n.message.includes("昨天到期"))).toMatchObject({ type: "overdue", link: `/projects/${s.P}/tasks/${t.overdue.id}` });
    expect(items.filter((n) => n.type === "due_soon")).toHaveLength(2);

    await run(`Bearer ${SECRET}`);
    expect(await list(s.b)).toHaveLength(3); // 不重複
  });

  test("改截止日或換負責人後，會依新設定再提醒一次", async () => {
    const s = await setup();
    const t = await s.task("改期任務", 1);
    await run(`Bearer ${SECRET}`);
    expect(await list(s.b)).toHaveLength(1);

    await db.task.update({ where: { id: t.id }, data: { dueDate: day(0) } });
    await run(`Bearer ${SECRET}`);
    expect((await list(s.b))[0].message).toContain("今天");

    await db.task.update({ where: { id: t.id }, data: { assigneeId: s.carol.id } });
    await run(`Bearer ${SECRET}`);
    expect(await messages(s.c)).toEqual([`你負責的任務「改期任務」今天（${addDays(today(), 0)}）到期`]);
    expect(await list(s.b)).toHaveLength(2);
  });

  test("負責人已不是專案成員：不通知", async () => {
    const s = await setup();
    await s.task("離職者的任務", 1);
    await db.projectMember.delete({ where: { projectId_userId: { projectId: s.P, userId: s.bob.id } } });
    await run(`Bearer ${SECRET}`);
    expect(await db.notification.count({ where: { userId: s.bob.id } })).toBe(0);
  });

  test("有開 Email 通知的人會收到信", async () => {
    const s = await setup();
    await db.user.update({ where: { id: s.bob.id }, data: { emailNotifications: true } });
    const t0 = Date.now();
    await s.task("要寄信的任務", 1);
    await run(`Bearer ${SECRET}`);
    const m = await waitForMail(s.bob.email, `[M Projects] 你負責的任務「要寄信的任務」明天（${addDays(today(), 1)}）到期`, t0);
    expect(m.text).toContain("/tasks/");
    await run(`Bearer ${SECRET}`);
    await sleep(300);
    expect(mailsTo(s.bob.email).filter((x) => x.at >= t0)).toHaveLength(1);
  });
});

test("內建排程：設定 REMINDER_INTERVAL_MINUTES 後自動提醒（不需呼叫端點）", async () => {
  const s = await setup();
  await s.task("自動提醒的任務", 1);
  await expect.poll(async () => (await list(s.b)).map((n) => n.type), { timeout: 15_000 }).toEqual(["due_soon"]);
});
