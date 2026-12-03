import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { parseDateOnly } from "../src/lib/dates";

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Eddie" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: { name: "範本專案", description: "說明文字", weeklyReport: true, dailyRisk: true, members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const label = await db.label.create({ data: { projectId: p.id, name: "前端", color: "blue" } });
  const a = await db.task.create({
    data: {
      projectId: p.id, title: "任務甲", description: "描述甲", priority: "high", repeat: "weekly", status: "done", position: 1,
      assigneeId: editor.id, dueDate: parseDateOnly("2027-05-05")!, labels: { create: { labelId: label.id } },
      checklist: { create: [{ text: "項目一", done: true, position: 0 }, { text: "項目二", position: 1 }] },
    },
  });
  const b = await db.task.create({ data: { projectId: p.id, title: "任務乙", position: 2 } });
  await db.taskDependency.create({ data: { taskId: b.id, blockerId: a.id } });
  await db.comment.create({ data: { taskId: a.id, authorId: owner.id, body: "不複製的留言" } });
  await db.attachment.create({ data: { taskId: a.id, filename: "x.txt", mimeType: "text/plain", size: 1, storageKey: `k${Date.now()}${Math.random()}` } });
  return { P: p.id, a: a.id, b: b.id, owner, editor, o: await loginCookie(owner.email), e: await loginCookie(editor.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}

test.describe("複製任務", () => {
  test("複製欄位、標籤、檢查清單（未勾選）；不複製留言、附件、前置任務；狀態回待辦", async () => {
    const s = await setup();
    const r = await api("POST", `/api/tasks/${s.a}/duplicate`, { cookie: s.e });
    expect(r.status).toBe(200);
    const copy = await db.task.findUniqueOrThrow({ where: { id: r.body.id }, include: { labels: true, checklist: { orderBy: { position: "asc" } }, comments: true, attachments: true, blockedBy: true, activities: true } });
    expect(copy).toMatchObject({ projectId: s.P, title: "任務甲（複本）", description: "描述甲", priority: "high", repeat: "weekly", status: "todo", assigneeId: s.editor.id });
    expect(copy.dueDate?.toISOString().slice(0, 10)).toBe("2027-05-05");
    expect(copy.labels).toHaveLength(1);
    expect(copy.checklist.map((c) => [c.text, c.done])).toEqual([["項目一", false], ["項目二", false]]);
    expect([copy.comments.length, copy.attachments.length, copy.blockedBy.length]).toEqual([0, 0, 0]);
    expect(copy.activities).toMatchObject([{ field: "created", actorId: s.editor.id }]);
    // 原任務不變
    expect((await db.task.findUniqueOrThrow({ where: { id: s.a } })).status).toBe("done");
    expect(await db.checklistItem.count({ where: { taskId: s.a, done: true } })).toBe(1);
  });

  test("標題太長會截短；檢視者 403、非成員 404", async () => {
    const s = await setup();
    const long = await db.task.create({ data: { projectId: s.P, title: "長".repeat(200) } });
    const r = await api("POST", `/api/tasks/${long.id}/duplicate`, { cookie: s.o });
    const copy = await db.task.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(copy.title.length).toBe(200);
    expect(copy.title.endsWith("（複本）")).toBe(true);
    expect((await api("POST", `/api/tasks/${s.a}/duplicate`, { cookie: s.v })).status).toBe(403);
    expect((await api("POST", `/api/tasks/${s.a}/duplicate`, { cookie: s.x })).status).toBe(404);
    expect((await api("POST", `/api/tasks/${s.a}/duplicate`)).status).toBe(401);
  });
});

test.describe("複製專案", () => {
  test("結構複製：標籤、任務、檢查清單、前置關係；待辦、無負責人與截止日；只有擁有者；不帶成員與自動設定", async () => {
    const s = await setup();
    expect((await api("POST", `/api/projects/${s.P}/duplicate`, { cookie: s.e })).status).toBe(403);
    expect((await api("POST", `/api/projects/${s.P}/duplicate`, { cookie: s.x })).status).toBe(404);

    const r = await api("POST", `/api/projects/${s.P}/duplicate`, { cookie: s.o });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: "範本專案（複本）", tasks: 2 });
    const copy = await db.project.findUniqueOrThrow({
      where: { id: r.body.id },
      include: { members: true, labels: true, tasks: { orderBy: { position: "asc" }, include: { labels: { include: { label: true } }, checklist: { orderBy: { position: "asc" } }, blockedBy: { include: { blocker: true } }, comments: true, attachments: true } } },
    });
    expect(copy).toMatchObject({ description: "說明文字", weeklyReport: false, dailyRisk: false });
    expect(copy.members.map((m) => [m.userId, m.role])).toEqual([[s.owner.id, "owner"]]);
    expect(copy.labels.map((l) => [l.name, l.color])).toEqual([["前端", "blue"]]);
    const [a, b] = copy.tasks;
    expect(a).toMatchObject({ title: "任務甲", description: "描述甲", priority: "high", repeat: "weekly", status: "todo", assigneeId: null, dueDate: null });
    expect(a.id).not.toBe(s.a);
    expect(a.labels.map((l) => l.labelId)).toEqual([copy.labels[0].id]); // 指向新專案自己的標籤
    expect(a.checklist.map((c) => [c.text, c.done])).toEqual([["項目一", false], ["項目二", false]]);
    expect(a.comments).toHaveLength(0);
    expect(a.attachments).toHaveLength(0);
    expect(b.blockedBy.map((d) => d.blocker.id)).toEqual([a.id]); // 前置關係指向新專案的任務
    // 原專案完全不變
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(2);
    expect(await db.projectMember.count({ where: { projectId: s.P } })).toBe(3);
    expect((await db.task.findUniqueOrThrow({ where: { id: s.a } })).status).toBe("done");
  });

  test("複製頻率限制：每人每小時 10 次", async () => {
    const s = await setup();
    const o = await createUser();
    const c = await loginCookie(o.email);
    const p = (await api("POST", "/api/projects", { cookie: c, body: { name: "小專案" } })).body.id as string;
    for (let i = 0; i < 10; i++) expect((await api("POST", `/api/projects/${p}/duplicate`, { cookie: c })).status).toBe(200);
    expect((await api("POST", `/api/projects/${p}/duplicate`, { cookie: c })).status).toBe(429);
    expect(s.P).toBeTruthy();
  });
});

test("瀏覽器：任務詳情「複製任務」→ 跳到副本；專案設定「複製這個專案」→ 跳到新專案", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.a}`);
  await page.getByRole("button", { name: "複製任務", exact: true }).click();
  await page.waitForURL((u) => u.pathname.startsWith(`/projects/${s.P}/tasks/`) && !u.pathname.endsWith(s.a));
  await expect(page.getByLabel("標題")).toHaveValue("任務甲（複本）");

  await page.goto(`/projects/${s.P}/settings`);
  await page.getByRole("button", { name: "複製這個專案" }).click();
  await page.waitForURL((u) => /^\/projects\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith(s.P));
  await expect(page.getByRole("heading", { name: "範本專案（複本）" })).toBeVisible();
  await expect(page.getByTestId("card")).toHaveCount(3); // 原本 2 個＋剛才複製的 1 個
});
