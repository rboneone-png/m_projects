import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { isBlocked, wouldCycle } from "../src/lib/dependencies";

test("純函式：循環偵測、是否被擋住", () => {
  const e = new Map([["B", ["A"]], ["C", ["B"]]]); // B 等 A、C 等 B
  expect(wouldCycle(e, "A", ["C"])).toBe(true); // A 等 C → A→C→B→A
  expect(wouldCycle(e, "A", ["B"])).toBe(true);
  expect(wouldCycle(e, "C", ["A"])).toBe(false);
  expect(wouldCycle(e, "A", ["A"])).toBe(true);
  expect(wouldCycle(new Map(), "A", [])).toBe(false);
  expect(isBlocked([{ status: "done" }, { status: "todo" }])).toBe(true);
  expect(isBlocked([{ status: "done" }])).toBe(false);
  expect(isBlocked([])).toBe(false);
});

async function setup() {
  const [owner, worker, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: { name: "相依專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: worker.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const other = await db.project.create({ data: { name: "別的", members: { create: [{ userId: owner.id, role: "owner" }] } } });
  const mk = (title: string, extra: object = {}) => db.task.create({ data: { projectId: p.id, title, ...extra } });
  return {
    P: p.id, owner, worker, mk,
    foreign: (await db.task.create({ data: { projectId: other.id, title: "外專案" } })).id,
    o: await loginCookie(owner.email), w: await loginCookie(worker.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email),
  };
}
const setBlockers = (cookie: string, id: string, blockerIds: string[]) => api("PATCH", `/api/tasks/${id}`, { cookie, body: { blockerIds } });
const blockerTitles = async (id: string) => (await db.taskDependency.findMany({ where: { taskId: id }, include: { blocker: true } })).map((d) => d.blocker.title).sort();
const notes = async (userId: string) => (await db.notification.findMany({ where: { userId, type: "unblocked" } })).map((n) => n.message);

test.describe("任務相依 API", () => {
  test("設定前置任務：記活動、權限、不能自己等自己、不能跨專案、不能繞成圈", async () => {
    const s = await setup();
    const a = await s.mk("A"), b = await s.mk("B"), c = await s.mk("C");

    expect((await setBlockers(s.w, b.id, [a.id])).status).toBe(200);
    expect(await blockerTitles(b.id)).toEqual(["A"]);
    expect(await db.taskActivity.findFirst({ where: { taskId: b.id, field: "blockers" } })).toMatchObject({ fromValue: null, toValue: "A" });
    await setBlockers(s.w, b.id, [a.id]); // 沒變不記
    expect(await db.taskActivity.count({ where: { taskId: b.id, field: "blockers" } })).toBe(1);

    expect((await setBlockers(s.v, b.id, [])).status).toBe(403);
    expect((await setBlockers(s.x, b.id, [])).status).toBe(404);
    expect((await setBlockers(s.o, b.id, [b.id])).status).toBe(400);
    expect((await setBlockers(s.o, b.id, [s.foreign])).status).toBe(400);
    expect((await setBlockers(s.o, b.id, ["不存在"])).status).toBe(400);

    expect((await setBlockers(s.o, c.id, [b.id])).status).toBe(200); // C 等 B 等 A
    const loop = await setBlockers(s.o, a.id, [c.id]); // A 等 C → 繞成圈
    expect(loop.status).toBe(400);
    expect(loop.body.error).toContain("互相等待");
    expect(await blockerTitles(a.id)).toEqual([]);

    expect((await setBlockers(s.o, b.id, [])).status).toBe(200);
    expect(await db.taskActivity.findFirst({ where: { taskId: b.id, field: "blockers" }, orderBy: { createdAt: "desc" } })).toMatchObject({ fromValue: "A", toValue: null });
    expect(await blockerTitles(b.id)).toEqual([]);
  });

  test("上限 10 個；刪除任務時相依一併移除", async () => {
    const s = await setup();
    const t = await s.mk("主任務");
    const many = await Promise.all(Array.from({ length: 11 }, (_, i) => s.mk(`前${i}`)));
    expect((await setBlockers(s.o, t.id, many.slice(0, 10).map((m) => m.id))).status).toBe(200);
    expect((await setBlockers(s.o, t.id, many.map((m) => m.id))).status).toBe(400);
    await api("DELETE", `/api/tasks/${many[0].id}`, { cookie: s.o });
    expect(await db.taskDependency.count({ where: { taskId: t.id } })).toBe(9);
  });

  test("前置任務全部完成 → 通知負責人可以開始；還有沒完成的不通知；做完或已開始的不通知", async () => {
    const s = await setup();
    const a = await s.mk("前置甲"), b = await s.mk("前置乙");
    const waiting = await s.mk("等待中", { assigneeId: s.worker.id });
    const started = await s.mk("已開始", { assigneeId: s.worker.id, status: "in_progress" });
    const nobody = await s.mk("沒人負責");
    for (const t of [waiting, started, nobody]) await setBlockers(s.o, t.id, [a.id, b.id]);

    await api("PATCH", `/api/tasks/${a.id}`, { cookie: s.o, body: { status: "done" } });
    expect(await notes(s.worker.id)).toEqual([]); // 乙還沒完成
    await api("PATCH", `/api/tasks/${b.id}`, { cookie: s.o, body: { status: "done" } });
    expect(await notes(s.worker.id)).toEqual(["你負責的任務「等待中」的前置任務都完成了，可以開始了"]);
    expect(await db.notification.findFirst({ where: { userId: s.worker.id, type: "unblocked" } })).toMatchObject({ taskId: waiting.id, link: `/projects/${s.P}/tasks/${waiting.id}` });
  });

  test("自己完成自己負責的任務擋住的任務，不會通知自己", async () => {
    const s = await setup();
    const a = await s.mk("前置", { assigneeId: s.worker.id });
    const b = await s.mk("後續", { assigneeId: s.worker.id });
    await setBlockers(s.o, b.id, [a.id]);
    await api("PATCH", `/api/tasks/${a.id}`, { cookie: s.w, body: { status: "done" } });
    expect(await notes(s.worker.id)).toEqual([]);
  });
});

test("瀏覽器：加前置任務 → 顯示被擋住 → 看板卡片 🔒 → 完成前置後解除；循環會顯示錯誤", async ({ page }) => {
  const s = await setup();
  const a = await s.mk("先做這個"), b = await s.mk("後做這個");
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${b.id}`);
  const sec = page.getByRole("region", { name: "相依任務" });
  await expect(sec).toContainText("沒有前置任務");
  await sec.getByLabel("新增前置任務").selectOption({ label: "先做這個（待辦）" });
  await expect(sec.getByTestId("blockers")).toContainText("先做這個");
  await expect(sec.getByTestId("blocked-note")).toHaveText("🔒 還有前置任務沒完成");
  await expect(page.getByText("把前置任務設為 先做這個")).toBeVisible();

  // 反方向：先做這個 → 在它的詳情頁看到「擋住了」，並且不能反過來設成互相等待
  await page.goto(`/projects/${s.P}/tasks/${a.id}`);
  await expect(page.getByTestId("blocking")).toContainText("後做這個");
  await page.getByRole("region", { name: "相依任務" }).getByLabel("新增前置任務").selectOption({ label: "後做這個（待辦）" });
  await expect(page.getByRole("region", { name: "相依任務" }).getByRole("alert")).toContainText("互相等待");

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card").filter({ hasText: "後做這個" }).getByTestId("card-blocked")).toBeVisible();
  await expect(page.getByTestId("card").filter({ hasText: "先做這個" }).getByTestId("card-blocked")).toHaveCount(0);

  await api("PATCH", `/api/tasks/${a.id}`, { cookie: s.o, body: { status: "done" } });
  await page.reload();
  await expect(page.getByTestId("card-blocked")).toHaveCount(0);

  await page.goto(`/projects/${s.P}/tasks/${b.id}`);
  await page.getByRole("button", { name: "移除前置任務「先做這個」" }).click();
  await expect(page.getByRole("region", { name: "相依任務" })).toContainText("沒有前置任務");
});

test("檢視者只能看前置任務，看不到編輯控制", async ({ page }) => {
  const s = await setup();
  const a = await s.mk("甲"), b = await s.mk("乙");
  await setBlockers(s.o, b.id, [a.id]);
  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${b.id}`);
  const sec = page.getByRole("region", { name: "相依任務" });
  await expect(sec.getByTestId("blockers")).toContainText("甲");
  await expect(sec.getByLabel("新增前置任務")).toHaveCount(0);
  await expect(sec.getByRole("button")).toHaveCount(0);
});
