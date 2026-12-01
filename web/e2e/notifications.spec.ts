import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, mailsTo, sleep, waitForMail } from "./helpers";

async function setup() {
  const [owner, alice, bob, viewer] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Alice" }),
    createUser({ name: "Bob" }),
    createUser({ name: "Vivi" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "通知測試專案",
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: alice.id, role: "editor" },
          { userId: bob.id, role: "editor" },
          { userId: viewer.id, role: "viewer" },
        ],
      },
    },
  });
  const [o, a, b, v] = await Promise.all([owner, alice, bob, viewer].map((u) => loginCookie(u.email)));
  const T = (await api("POST", "/api/tasks", { cookie: a, body: { projectId: project.id, title: "設計登入頁" } })).body.id as string;
  return { owner, alice, bob, viewer, P: project.id, T, o, a, b, v };
}

const list = async (cookie: string) => (await api("GET", "/api/notifications", { cookie })).body as {
  items: { id: string; type: string; message: string; link: string; readAt: string | null }[];
  unread: number;
};
const patchTask = (cookie: string, id: string, body: object) => api("PATCH", `/api/tasks/${id}`, { cookie, body });

test.describe("通知觸發", () => {
  test("被指派任務：通知負責人，不通知自己", async () => {
    const s = await setup();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id });
    const n = await list(s.b);
    expect(n.unread).toBe(1);
    expect(n.items[0]).toMatchObject({
      type: "assigned",
      message: "Alice 把任務「設計登入頁」指派給你",
      link: `/projects/${s.P}/tasks/${s.T}`,
    });
    expect((await list(s.a)).items).toHaveLength(0); // 觸發者本人不會收到

    await patchTask(s.a, s.T, { assigneeId: s.alice.id }); // 指派給自己
    expect((await list(s.a)).items).toHaveLength(0);
  });

  test("負責的任務被別人改狀態：通知負責人；自己改不通知；指派同時改狀態只發一則", async () => {
    const s = await setup();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id, status: "in_progress" });
    expect((await list(s.b)).items.map((x) => x.type)).toEqual(["assigned"]);

    await patchTask(s.a, s.T, { status: "done" });
    expect((await list(s.b)).items[0]).toMatchObject({ type: "status", message: "Alice 把你負責的任務「設計登入頁」改成「完成」" });

    await patchTask(s.b, s.T, { status: "todo" }); // 負責人自己改
    expect((await list(s.b)).items).toHaveLength(2);

    await patchTask(s.a, s.T, { priority: "high" }); // 其他欄位不通知
    expect((await list(s.b)).items).toHaveLength(2);
  });

  test("新留言：通知負責人與先前留言者（去重、不含自己）", async () => {
    const s = await setup();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id });
    const comment = (cookie: string, body: string) => api("POST", `/api/tasks/${s.T}/comments`, { cookie, body: { body } });

    await comment(s.v, "檢視者的問題：這頁要支援手機嗎？"); // → Bob（負責人）
    let b = await list(s.b);
    expect(b.items[0]).toMatchObject({ type: "comment", message: "Vivi 在任務「設計登入頁」留言：檢視者的問題：這頁要支援手機嗎？" });

    await comment(s.b, "要支援"); // → Vivi（先前留言者），Bob 自己不會收到
    expect((await list(s.v)).items[0]).toMatchObject({ type: "comment", message: "Bob 在任務「設計登入頁」留言：要支援" });
    b = await list(s.b);
    expect(b.items.filter((x) => x.type === "comment")).toHaveLength(1);

    await comment(s.o, "x".repeat(100)); // → Bob、Vivi 各一則；長留言截斷
    const v = await list(s.v);
    expect(v.items[0].message.endsWith("…")).toBe(true);
    expect((await list(s.b)).items.filter((x) => x.type === "comment")).toHaveLength(2);
    expect((await list(s.a)).items).toHaveLength(0); // Alice 沒負責也沒留言
  });

  test("加入專案、角色變更：通知當事人", async () => {
    const s = await setup();
    const newbie = await createUser({ name: "新人" });
    const c = await loginCookie(newbie.email);
    const members = `/api/projects/${s.P}/members`;
    await api("POST", members, { cookie: s.o, body: { email: newbie.email, role: "viewer" } });
    expect((await list(c)).items[0]).toMatchObject({ type: "member_added", message: "老闆 把你加入專案「通知測試專案」（檢視者）", link: `/projects/${s.P}` });

    await api("POST", members, { cookie: s.o, body: { email: newbie.email, role: "viewer" } }); // 角色沒變
    expect((await list(c)).items).toHaveLength(1);
    await api("POST", members, { cookie: s.o, body: { email: newbie.email, role: "editor" } });
    expect((await list(c)).items[0]).toMatchObject({ type: "role_changed", message: "老闆 把你在專案「通知測試專案」的角色改成編輯者" });
  });

  test("透過 AI 提案確認的變更也會通知，並標示「透過 AI」", async () => {
    const s = await setup();
    const a = await db.pendingAction.create({
      data: {
        userId: s.alice.id,
        projectId: s.P,
        type: "create_task",
        summary: "t",
        payload: JSON.stringify({ projectId: s.P, title: "AI 建的任務", assigneeId: s.bob.id }),
      },
    });
    await api("POST", `/api/actions/${a.id}`, { cookie: s.a, body: { decision: "approve" } });
    expect((await list(s.b)).items[0].message).toBe("Alice 把任務「AI 建的任務」指派給你（透過 AI）");
  });
});

test.describe("已讀與可見範圍", () => {
  test("標為已讀：單則、全部；只能動自己的", async () => {
    const s = await setup();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id });
    await patchTask(s.a, s.T, { status: "done" });
    const mine = await list(s.b);
    expect(mine.unread).toBe(2);
    expect((await api("GET", "/api/notifications?count=1", { cookie: s.b })).body).toEqual({ unread: 2 });

    // 別人拿 ID 來標記：沒有效果
    const r0 = await api("POST", "/api/notifications/read", { cookie: s.a, body: { ids: [mine.items[0].id] } });
    expect(r0.body.updated).toBe(0);
    expect((await list(s.b)).unread).toBe(2);

    const r1 = await api("POST", "/api/notifications/read", { cookie: s.b, body: { ids: [mine.items[0].id] } });
    expect(r1.body).toEqual({ updated: 1, unread: 1 });
    const r2 = await api("POST", "/api/notifications/read", { cookie: s.b, body: { all: true } });
    expect(r2.body).toEqual({ updated: 1, unread: 0 });
    expect((await api("POST", "/api/notifications/read", { cookie: s.b, body: {} })).status).toBe(400);
  });

  test("被移出專案後，該專案的通知隱藏；任務刪除時通知一併刪除", async () => {
    const s = await setup();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id });
    expect((await list(s.b)).unread).toBe(1);

    await api("DELETE", `/api/projects/${s.P}/members`, { cookie: s.o, body: { userId: s.bob.id } });
    const hidden = await list(s.b);
    expect(hidden.items).toHaveLength(0);
    expect(hidden.unread).toBe(0);

    await patchTask(s.a, s.T, { status: "done" }); // 已不是成員，不會再收到
    expect(await db.notification.count({ where: { userId: s.bob.id } })).toBe(1);

    await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.a });
    expect(await db.notification.count({ where: { userId: s.bob.id } })).toBe(0);
  });

  test("未登入 401", async () => {
    expect((await api("GET", "/api/notifications")).status).toBe(401);
    expect((await api("POST", "/api/notifications/read", { body: { all: true } })).status).toBe(401);
  });
});

test.describe("Email 通知", () => {
  test("預設不寄；開啟後寄出含連結的信；關閉後停止", async () => {
    const s = await setup();
    let t0 = Date.now();
    await patchTask(s.a, s.T, { assigneeId: s.bob.id });
    await sleep(400);
    expect(mailsTo(s.bob.email).filter((m) => m.at >= t0)).toHaveLength(0);

    expect((await api("PATCH", "/api/account", { cookie: s.b, body: { emailNotifications: "yes" } })).status).toBe(400);
    const on = await api("PATCH", "/api/account", { cookie: s.b, body: { emailNotifications: true } });
    expect(on.body.emailNotifications).toBe(true);
    expect(on.body.name).toBe("Bob"); // 沒提供的欄位不變

    t0 = Date.now();
    await patchTask(s.a, s.T, { status: "done" });
    const m = await waitForMail(s.bob.email, "[M Projects] Alice 把你負責的任務「設計登入頁」改成「完成」", t0);
    expect(m.text).toContain(`${APP}/projects/${s.P}/tasks/${s.T}`);

    await api("PATCH", "/api/account", { cookie: s.b, body: { emailNotifications: false } });
    t0 = Date.now();
    await patchTask(s.a, s.T, { status: "todo" });
    await sleep(400);
    expect(mailsTo(s.bob.email).filter((x) => x.at >= t0)).toHaveLength(0);
  });
});

test("瀏覽器：鈴鐺顯示未讀數，點通知前往任務並標為已讀", async ({ page }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await patchTask(s.a, s.T, { assigneeId: s.bob.id });
  await patchTask(s.a, s.T, { status: "in_progress" });

  await page.context().addCookies([{ name: "session", value: s.b.split("=")[1], url: APP }]);
  await page.goto("/");
  const bell = page.locator("header").getByRole("link", { name: /^通知/ });
  await expect(bell).toHaveAccessibleName("通知（2 則未讀）");

  await bell.click();
  await page.waitForURL("**/notifications");
  const items = page.getByTestId("notification");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toHaveAttribute("data-read", "false");

  await page.getByText("Alice 把任務「設計登入頁」指派給你").click();
  await page.waitForURL(`**/projects/${s.P}/tasks/${s.T}`);
  await expect(bell).toHaveAccessibleName("通知（1 則未讀）");

  await page.goto("/notifications");
  await page.click("button:has-text('全部標為已讀')");
  await expect(bell).toHaveAccessibleName("通知");
  await expect(page.locator("[data-read=false]")).toHaveCount(0);

  await page.goto("/settings");
  await page.getByLabel("也用 Email 通知我").check();
  await expect(page.getByText("已開啟 Email 通知")).toBeVisible();
  expect((await db.user.findUniqueOrThrow({ where: { id: s.bob.id } })).emailNotifications).toBe(true);
  expect(errors).toEqual([]);
});
