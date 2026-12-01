import { expect, test } from "@playwright/test";
import { isOverdue } from "../src/lib/dates";
import { api, createUser, db, loginCookie } from "./helpers";

/** 建立專案：owner / editor / editor2 / viewer，加上非成員 outsider 與一個任務 */
async function setup() {
  const [owner, editor, editor2, viewer, outsider] = await Promise.all([
    createUser({ name: "擁有者" }),
    createUser({ name: "編輯甲" }),
    createUser({ name: "編輯乙" }),
    createUser({ name: "檢視者" }),
    createUser({ name: "外人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "任務測試專案",
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: editor.id, role: "editor" },
          { userId: editor2.id, role: "editor" },
          { userId: viewer.id, role: "viewer" },
        ],
      },
    },
  });
  const [o, e, e2, v, x] = await Promise.all([owner, editor, editor2, viewer, outsider].map((u) => loginCookie(u.email)));
  const created = await api("POST", "/api/tasks", { cookie: e, body: { projectId: project.id, title: "原始標題" } });
  return { owner, editor, editor2, viewer, outsider, P: project.id, T: created.body.id as string, o, e, e2, v, x };
}

const detail = async (cookie: string, id: string) => (await api("GET", `/api/tasks/${id}`, { cookie })).body;
const patch = (cookie: string, id: string, body: object) => api("PATCH", `/api/tasks/${id}`, { cookie, body });

test.describe("任務詳情", () => {
  test("成員都能看，非成員 404；建立時記一筆活動", async () => {
    const s = await setup();
    expect((await api("GET", `/api/tasks/${s.T}`, { cookie: s.v })).status).toBe(200);
    expect((await api("GET", `/api/tasks/${s.T}`, { cookie: s.x })).status).toBe(404);
    const d = await detail(s.e, s.T);
    expect(d.activities).toHaveLength(1);
    expect(d.activities[0]).toMatchObject({ field: "created", toValue: "原始標題", viaAi: false });
    expect(d.activities[0].actor.name).toBe("編輯甲");
  });

  test("編輯各欄位，每個實際變更記一筆活動", async () => {
    const s = await setup();
    const r = await patch(s.e, s.T, {
      title: "  新標題  ",
      description: "## 說明\n- 第一點",
      status: "in_progress",
      priority: "high",
      assigneeId: s.editor2.id,
      dueDate: "2027-01-15",
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ title: "新標題", status: "in_progress", priority: "high", assigneeId: s.editor2.id });
    expect(r.body.dueDate).toBe("2027-01-15T00:00:00.000Z");

    const acts = (await detail(s.e, s.T)).activities;
    const by = (f: string) => acts.find((a: { field: string }) => a.field === f);
    expect(by("title")).toMatchObject({ fromValue: "原始標題", toValue: "新標題" });
    expect(by("description")).toMatchObject({ fromValue: null, toValue: null }); // 長文不存進紀錄
    expect(by("status")).toMatchObject({ fromValue: "todo", toValue: "in_progress" });
    expect(by("assignee")).toMatchObject({ fromValue: null, toValue: "編輯乙" }); // 存名字，不存 ID
    expect(by("dueDate")).toMatchObject({ fromValue: null, toValue: "2027-01-15" });

    // 沒有實際變更 → 不記錄
    const count = acts.length;
    await patch(s.e, s.T, { title: "新標題", priority: "high", dueDate: "2027-01-15" });
    expect((await detail(s.e, s.T)).activities).toHaveLength(count);

    // 清除負責人與截止日
    await patch(s.e, s.T, { assigneeId: null, dueDate: null });
    const d = await detail(s.e, s.T);
    expect(d.assigneeId).toBeNull();
    expect(d.dueDate).toBeNull();
    expect(d.activities[0].field === "assignee" || d.activities[0].field === "dueDate").toBe(true);
  });

  test("輸入驗證與權限", async () => {
    const s = await setup();
    expect((await patch(s.v, s.T, { title: "檢視者改" })).status).toBe(403);
    expect((await patch(s.x, s.T, { title: "外人改" })).status).toBe(404);
    expect((await patch(s.e, s.T, { title: "   " })).status).toBe(400);
    expect((await patch(s.e, s.T, { title: "x".repeat(201) })).status).toBe(400);
    expect((await patch(s.e, s.T, { status: "archived" })).status).toBe(400);
    expect((await patch(s.e, s.T, { dueDate: "2027/01/15" })).status).toBe(400);
    expect((await patch(s.e, s.T, { dueDate: "2027-02-30" })).status).toBe(400);
    expect((await patch(s.e, s.T, { assigneeId: s.outsider.id })).status).toBe(403); // 負責人必須是成員
    // 不允許的欄位（例如把任務搬到別的專案）
    const other = await db.project.create({ data: { name: "別的專案" } });
    expect((await patch(s.e, s.T, { projectId: other.id })).status).toBe(400);
    expect((await detail(s.e, s.T)).projectId).toBe(s.P);
  });

  test("刪除任務會一併刪除留言與活動紀錄", async () => {
    const s = await setup();
    await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.e, body: { body: "留言" } });
    expect((await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.v })).status).toBe(403);
    expect((await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.e })).status).toBe(200);
    expect(await db.comment.count({ where: { taskId: s.T } })).toBe(0);
    expect(await db.taskActivity.count({ where: { taskId: s.T } })).toBe(0);
  });
});

test.describe("留言", () => {
  test("新增：成員都可以（包含檢視者），非成員不行；內容驗證", async () => {
    const s = await setup();
    const add = (cookie: string, body: unknown) => api("POST", `/api/tasks/${s.T}/comments`, { cookie, body: { body } });
    const r = await add(s.e, "  **重要**：記得先做設計  ");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ body: "**重要**：記得先做設計", author: { name: "編輯甲" } });
    const byViewer = await add(s.v, "檢視者留言");
    expect(byViewer.status).toBe(200);
    expect(byViewer.body.author.name).toBe("檢視者");
    expect((await add(s.x, "外人留言")).status).toBe(404);
    expect((await add(s.e, "   ")).status).toBe(400);
    expect((await add(s.e, "x".repeat(5001))).status).toBe(400);
    expect((await detail(s.v, s.T)).comments).toHaveLength(2);
  });

  test("編輯：只能改自己的；刪除：自己的或擁有者", async () => {
    const s = await setup();
    const c = (await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.e, body: { body: "原留言" } })).body.id;
    const edit = (cookie: string) => api("PATCH", `/api/comments/${c}`, { cookie, body: { body: "改過的留言" } });
    const del = (cookie: string, id = c) => api("DELETE", `/api/comments/${id}`, { cookie });

    expect((await edit(s.e2)).status).toBe(403);
    expect((await edit(s.o)).status).toBe(403); // 擁有者也不能改別人的內容
    expect((await edit(s.x)).status).toBe(404);
    const ok = await edit(s.e);
    expect(ok.status).toBe(200);
    expect(ok.body.body).toBe("改過的留言");
    expect(ok.body.editedAt).toBeTruthy();

    expect((await del(s.e2)).status).toBe(403);
    expect((await del(s.v)).status).toBe(403); // 檢視者不能刪別人的
    expect((await del(s.x)).status).toBe(404);
    expect((await del(s.o)).status).toBe(200); // 擁有者可刪任何留言

    const mine = (await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.e2, body: { body: "乙的留言" } })).body.id;
    expect((await del(s.e2, mine)).status).toBe(200);
  });

  test("檢視者可以編輯、刪除自己的留言；被移出專案後就不行", async () => {
    const s = await setup();
    const c = (await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.v, body: { body: "檢視者的留言" } })).body.id;
    expect((await api("PATCH", `/api/comments/${c}`, { cookie: s.v, body: { body: "改過" } })).status).toBe(200);

    const c2 = (await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.v, body: { body: "第二則" } })).body.id;
    expect((await api("DELETE", `/api/comments/${c2}`, { cookie: s.v })).status).toBe(200);

    await db.projectMember.delete({ where: { projectId_userId: { projectId: s.P, userId: s.viewer.id } } });
    expect((await api("PATCH", `/api/comments/${c}`, { cookie: s.v, body: { body: "再改" } })).status).toBe(404);
    expect((await api("DELETE", `/api/comments/${c}`, { cookie: s.v })).status).toBe(404);
    expect((await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.v, body: { body: "x" } })).status).toBe(404);
  });
});

test.describe("AI 提案與活動紀錄", () => {
  test("AI 建立／修改任務會標示「透過 AI」；不合法的修改不會執行", async () => {
    const s = await setup();
    const propose = (type: string, payload: object) =>
      db.pendingAction.create({ data: { userId: s.editor.id, projectId: s.P, type, summary: "t", payload: JSON.stringify(payload) } });
    const approve = (id: string) => api("POST", `/api/actions/${id}`, { cookie: s.e, body: { decision: "approve" } });

    const a1 = await propose("create_task", { projectId: s.P, title: "AI 建的任務", dueDate: "2027-03-01T10:00:00Z" });
    expect((await approve(a1.id)).status).toBe(200);
    const t = await db.task.findFirstOrThrow({ where: { projectId: s.P, title: "AI 建的任務" }, include: { activities: true } });
    expect(t.dueDate?.toISOString()).toBe("2027-03-01T00:00:00.000Z"); // 只取日期
    expect(t.activities[0]).toMatchObject({ field: "created", viaAi: true, actorId: s.editor.id });

    const a2 = await propose("update_task", { taskId: t.id, status: "done" });
    expect((await approve(a2.id)).status).toBe(200);
    expect((await detail(s.e, t.id)).activities[0]).toMatchObject({ field: "status", toValue: "done", viaAi: true });

    const bad = await propose("update_task", { taskId: t.id, dueDate: "明天" });
    expect((await approve(bad.id)).status).toBe(400);
    expect((await db.pendingAction.findUniqueOrThrow({ where: { id: bad.id } })).status).toBe("pending");
  });
});

test("逾期判斷以日期為準：今天到期不算逾期", () => {
  expect(isOverdue("2027-01-15", "todo", "2027-01-15")).toBe(false);
  expect(isOverdue("2027-01-14", "todo", "2027-01-15")).toBe(true);
  expect(isOverdue("2027-01-14", "done", "2027-01-15")).toBe(false);
  expect(isOverdue(null, "todo", "2027-01-15")).toBe(false);
});

test.describe("瀏覽器：任務詳情頁", () => {
  test("編輯者：改標題、描述、負責人、截止日，留言並編輯，活動紀錄更新", async ({ page }) => {
    const s = await setup();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: "http://localhost:3123" }]);

    await page.goto(`/projects/${s.P}`);
    await page.getByRole("link", { name: "原始標題" }).click();
    await page.waitForURL(`**/projects/${s.P}/tasks/${s.T}`);

    const title = page.getByLabel("任務標題");
    await title.fill("改過的標題");
    await title.press("Enter");
    await expect(page.getByTestId("activity")).toContainText("把標題從「原始標題」改成「改過的標題」");

    await page.click("button:has-text('編輯')");
    await page.getByLabel("任務描述").fill("## 驗收條件\n- [x] 能登入\n- **必須**有測試");
    await page.click("button:has-text('儲存')");
    await expect(page.locator(".prose h2", { hasText: "驗收條件" })).toBeVisible();
    await expect(page.locator(".prose strong", { hasText: "必須" })).toBeVisible();

    await page.getByLabel("負責人").selectOption({ label: "編輯乙" });
    await expect(page.getByTestId("activity")).toContainText("指派給 編輯乙");
    await page.getByLabel(/截止日/).fill("2027-01-15");
    await expect(page.getByTestId("activity")).toContainText("設定截止日為 2027-01-15");

    await page.getByLabel("新增留言").fill("第一則 **留言**");
    await page.click("button:has-text('留言')");
    const comment = page.getByTestId("comment").first();
    await expect(comment.locator("strong", { hasText: "留言" })).toBeVisible();
    await comment.getByRole("button", { name: "編輯" }).click();
    await page.getByLabel("編輯留言").fill("改過的留言");
    await comment.getByRole("button", { name: "儲存" }).click();
    await expect(comment).toContainText("改過的留言");
    await expect(comment).toContainText("（已編輯）");

    await page.goto(`/projects/${s.P}`);
    const card = page.locator(".cursor-grab", { hasText: "改過的標題" });
    await expect(card).toContainText("💬 1");
    await expect(card).toContainText("@編輯乙");
    expect(errors).toEqual([]);
  });

  test("檢視者：欄位唯讀，但可以留言", async ({ page }) => {
    const s = await setup();
    await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: "http://localhost:3123" }]);
    await page.goto(`/projects/${s.P}/tasks/${s.T}`);
    await expect(page.getByRole("heading", { name: "原始標題" })).toBeVisible();
    await expect(page.getByLabel("狀態")).toBeDisabled();
    await expect(page.getByLabel("負責人")).toBeDisabled();
    await expect(page.getByLabel("任務標題")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "刪除任務" })).toHaveCount(0);

    await page.getByLabel("新增留言").fill("檢視者的意見");
    await page.click("button:has-text('留言')");
    const comment = page.getByTestId("comment").first();
    await expect(comment).toContainText("檢視者的意見");
    await expect(comment.getByRole("button", { name: "編輯" })).toBeVisible(); // 自己的留言可以編輯
  });

  test("任務不屬於網址上的專案 → 404", async ({ page }) => {
    const s = await setup();
    const other = await db.project.create({ data: { name: "別的", members: { create: [{ userId: s.editor.id, role: "editor" }] } } });
    await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: "http://localhost:3123" }]);
    const res = await page.goto(`/projects/${other.id}/tasks/${s.T}`);
    expect(res?.status()).toBe(404);
  });
});
