import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Eddie" }),
    createUser({ name: "Vivi" }),
    createUser({ name: "路人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "清單專案",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const [o, e, v, x] = await Promise.all([owner, editor, viewer, outsider].map((u) => loginCookie(u.email)));
  const T = (await api("POST", "/api/tasks", { cookie: e, body: { projectId: project.id, title: "上線準備" } })).body.id as string;
  return { owner, editor, viewer, P: project.id, T, o, e, v, x };
}

type Item = { id: string; text: string; done: boolean };
const items = (taskId: string) => db.checklistItem.findMany({ where: { taskId }, orderBy: { position: "asc" } });
const texts = async (taskId: string) => (await items(taskId)).map((i) => i.text);
const activities = async (taskId: string) =>
  (await db.taskActivity.findMany({ where: { taskId, field: "checklist" }, orderBy: { createdAt: "asc" } })).map((a) => a.toValue);

test.describe("檢查清單 API", () => {
  test("新增、勾選、改字、刪除、排序，並記錄活動", async () => {
    const s = await setup();
    const url = `/api/tasks/${s.T}/checklist`;
    const r1 = await api("POST", url, { cookie: s.e, body: { text: "  寫測試  " } });
    expect(r1.status).toBe(200);
    expect((r1.body.items as Item[]).map((i) => i.text)).toEqual(["寫測試"]);
    await api("POST", url, { cookie: s.e, body: { items: ["部署", "通知客戶"] } });
    expect(await texts(s.T)).toEqual(["寫測試", "部署", "通知客戶"]);

    const [a, b, c] = await items(s.T);
    expect((await api("PATCH", `/api/checklist/${a.id}`, { cookie: s.e, body: { done: true } })).body.done).toBe(true);
    await api("PATCH", `/api/checklist/${a.id}`, { cookie: s.e, body: { done: true } }); // 沒變不記活動
    await api("PATCH", `/api/checklist/${b.id}`, { cookie: s.e, body: { text: "部署到正式環境" } });
    await api("DELETE", `/api/checklist/${c.id}`, { cookie: s.e });

    expect((await api("POST", `${url}/reorder`, { cookie: s.e, body: { ids: [b.id, a.id] } })).status).toBe(200);
    expect(await texts(s.T)).toEqual(["部署到正式環境", "寫測試"]);
    expect(await activities(s.T)).toEqual(["新增項目「寫測試」", "新增 2 個項目", "完成項目「寫測試」", "刪除項目「通知客戶」"]);

    // 任務詳情 API 也包含清單
    const detail = (await api("GET", `/api/tasks/${s.T}`, { cookie: s.v })).body;
    expect(detail.checklist.map((i: Item) => [i.text, i.done])).toEqual([["部署到正式環境", false], ["寫測試", true]]);
  });

  test("輸入驗證：空白、過長、一次太多、超過上限、排序清單不符", async () => {
    const s = await setup();
    const url = `/api/tasks/${s.T}/checklist`;
    const post = (body: object) => api("POST", url, { cookie: s.e, body });
    expect((await post({ text: "   " })).status).toBe(400);
    expect((await post({ text: "x".repeat(201) })).status).toBe(400);
    expect((await post({ items: [] })).status).toBe(400);
    expect((await post({ items: Array.from({ length: 21 }, (_, i) => `${i}`) })).status).toBe(400);
    expect((await post({ text: "a", extra: 1 })).status).toBe(400);

    await db.checklistItem.createMany({ data: Array.from({ length: 99 }, (_, i) => ({ taskId: s.T, text: `#${i}`, position: i })) });
    expect((await post({ items: ["一", "二"] })).status).toBe(400);
    expect((await post({ text: "第 100 項" })).status).toBe(200);

    const [first] = await items(s.T);
    expect((await api("PATCH", `/api/checklist/${first.id}`, { cookie: s.e, body: { text: "" } })).status).toBe(400);
    expect((await api("PATCH", `/api/checklist/${first.id}`, { cookie: s.e, body: { done: "yes" } })).status).toBe(400);
    expect((await api("POST", `${url}/reorder`, { cookie: s.e, body: { ids: [first.id] } })).status).toBe(400);
  });

  test("權限：檢視者唯讀（403）；非成員一律 404；不能把別的任務的項目拿來排序", async () => {
    const s = await setup();
    const url = `/api/tasks/${s.T}/checklist`;
    await api("POST", url, { cookie: s.e, body: { text: "項目" } });
    const [it] = await items(s.T);

    expect((await api("POST", url, { cookie: s.v, body: { text: "x" } })).status).toBe(403);
    expect((await api("PATCH", `/api/checklist/${it.id}`, { cookie: s.v, body: { done: true } })).status).toBe(403);
    expect((await api("DELETE", `/api/checklist/${it.id}`, { cookie: s.v })).status).toBe(403);
    expect((await api("POST", `${url}/reorder`, { cookie: s.v, body: { ids: [it.id] } })).status).toBe(403);

    expect((await api("POST", url, { cookie: s.x, body: { text: "x" } })).status).toBe(404);
    expect((await api("PATCH", `/api/checklist/${it.id}`, { cookie: s.x, body: { done: true } })).status).toBe(404);
    expect((await api("DELETE", `/api/checklist/${it.id}`, { cookie: s.x })).status).toBe(404);
    expect((await api("PATCH", `/api/checklist/nope`, { cookie: s.e, body: { done: true } })).status).toBe(404);
    expect((await items(s.T))[0].done).toBe(false);

    const T2 = (await api("POST", "/api/tasks", { cookie: s.e, body: { projectId: s.P, title: "另一個任務" } })).body.id;
    expect((await api("POST", `/api/tasks/${T2}/checklist/reorder`, { cookie: s.e, body: { ids: [it.id] } })).status).toBe(400);

    await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.e }); // 刪任務時項目一併刪除
    expect(await db.checklistItem.count({ where: { taskId: s.T } })).toBe(0);
  });
});

test.describe("AI 提案", () => {
  const pending = (userId: string, projectId: string, type: string, payload: object) =>
    db.pendingAction.create({ data: { userId, projectId, type, summary: "t", payload: JSON.stringify(payload) } });

  test("新增任務時附檢查清單；在既有任務加項目；活動標示透過 AI", async () => {
    const s = await setup();
    const a1 = await pending(s.editor.id, s.P, "create_task", { projectId: s.P, title: "AI 任務", checklist: ["步驟一", "步驟二"] });
    expect((await api("POST", `/api/actions/${a1.id}`, { cookie: s.e, body: { decision: "approve" } })).status).toBe(200);
    const t = await db.task.findFirstOrThrow({ where: { projectId: s.P, title: "AI 任務" } });
    expect(await texts(t.id)).toEqual(["步驟一", "步驟二"]);

    const a2 = await pending(s.editor.id, s.P, "add_checklist", { taskId: s.T, items: ["檢查 log"] });
    await api("POST", `/api/actions/${a2.id}`, { cookie: s.e, body: { decision: "approve" } });
    expect(await texts(s.T)).toEqual(["檢查 log"]);
    const act = await db.taskActivity.findFirstOrThrow({ where: { taskId: s.T, field: "checklist" } });
    expect(act.viaAi).toBe(true);
  });

  test("確認時重新檢查權限：提出後被降為檢視者就不能執行", async () => {
    const s = await setup();
    const a = await pending(s.editor.id, s.P, "add_checklist", { taskId: s.T, items: ["x"] });
    await db.projectMember.update({ where: { projectId_userId: { projectId: s.P, userId: s.editor.id } }, data: { role: "viewer" } });
    expect((await api("POST", `/api/actions/${a.id}`, { cookie: s.e, body: { decision: "approve" } })).status).toBe(403);
    expect(await texts(s.T)).toEqual([]);
  });
});

test("瀏覽器：新增（含多行貼上）、勾選、進度、改字、排序、刪除；看板顯示進度；檢視者唯讀", async ({ page, browser }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);

  const input = page.getByLabel("新增項目");
  await input.fill("寫測試");
  await input.press("Enter");
  const rows = page.getByTestId("checklist-item");
  const rowTexts = page.getByTestId("checklist-text");
  await expect(rows).toHaveCount(1);
  await expect(input).toHaveValue("");

  await input.fill("- [ ] 部署\n- 通知客戶\n\n3. 寫週報");
  await page.getByRole("button", { name: "新增", exact: true }).click();
  await expect(rowTexts).toHaveText(["寫測試", "部署", "通知客戶", "寫週報"]);

  await page.getByRole("checkbox", { name: "寫測試" }).check();
  await expect(page.getByTestId("checklist-progress")).toHaveText("1/4");
  await expect(page.getByText("完成項目「寫測試」")).toBeVisible(); // 活動紀錄

  await page.getByText("通知客戶", { exact: true }).click();
  const edit = page.getByLabel("編輯項目");
  await edit.fill("通知 VIP 客戶");
  await edit.press("Enter");
  await expect(rowTexts.nth(2)).toHaveText("通知 VIP 客戶");

  await rows.nth(3).hover();
  await page.getByRole("button", { name: "上移「寫週報」" }).click();
  await expect(rowTexts).toHaveText(["寫測試", "部署", "寫週報", "通知 VIP 客戶"]);
  await rows.nth(1).hover();
  await page.getByRole("button", { name: "刪除「部署」" }).click();
  await expect(rowTexts).toHaveText(["寫測試", "寫週報", "通知 VIP 客戶"]);
  expect(await texts(s.T)).toEqual(["寫測試", "寫週報", "通知 VIP 客戶"]);

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card-checklist")).toHaveText("☑ 1/3");

  // 檢視者：看得到，但不能改
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const vp = await ctx.newPage();
  await vp.goto(`${APP}/projects/${s.P}/tasks/${s.T}`);
  await expect(vp.getByTestId("checklist-item")).toHaveCount(3);
  await expect(vp.getByRole("checkbox", { name: "寫週報" })).toBeDisabled();
  await expect(vp.getByLabel("新增項目")).toHaveCount(0);
  await expect(vp.getByRole("button", { name: /^刪除「/ })).toHaveCount(0);
  await ctx.close();
  expect(errors).toEqual([]);
});
