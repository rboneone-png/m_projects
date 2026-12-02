import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [a, b] = await Promise.all([createUser({ name: "小明" }), createUser({ name: "小華" })]);
  const p = await db.project.create({ data: { name: "偏好專案", members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "editor" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "任務", assigneeId: b.id } });
  return { a, b, P: p.id, T: t.id, ca: await loginCookie(a.email), cb: await loginCookie(b.email) };
}
const count = (userId: string, type: string) => db.notification.count({ where: { userId, type } });

test("靜音：留言與狀態通知不發；被指派與被提到不能關；取消靜音後恢復", async () => {
  const s = await setup();
  const put = (cookie: string, muted: unknown) => api("PUT", "/api/account/notify-prefs", { cookie, body: { muted } });
  expect((await put(s.cb, ["comment", "status"])).body.muted).toEqual(["comment", "status"]);
  expect((await api("GET", "/api/account/notify-prefs", { cookie: s.cb })).body.muted).toEqual(["comment", "status"]);

  await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.ca, body: { body: "嗨" } });
  await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.ca, body: { status: "in_progress" } });
  expect(await count(s.b.id, "comment")).toBe(0);
  expect(await count(s.b.id, "status")).toBe(0);

  // 被提到、被指派不受影響
  await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.ca, body: { body: `@[小華](mention:${s.b.id}) 看一下` } });
  expect(await count(s.b.id, "mention")).toBe(1);
  const t2 = await db.task.create({ data: { projectId: s.P, title: "新的" } });
  await api("PATCH", `/api/tasks/${t2.id}`, { cookie: s.ca, body: { assigneeId: s.b.id } });
  expect(await count(s.b.id, "assigned")).toBe(1);

  // 別人不受影響（小明收到小華的留言）
  await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.cb, body: { body: "收到" } });
  expect(await count(s.a.id, "comment")).toBe(1);

  await put(s.cb, []);
  await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.ca, body: { body: "再留言" } });
  expect(await count(s.b.id, "comment")).toBe(1);
});

test("API 驗證：不能靜音被指派等類型、未知類型、型別錯誤；要登入；整組取代", async () => {
  const s = await setup();
  const put = (cookie: string, body: unknown) => api("PUT", "/api/account/notify-prefs", { cookie, body });
  for (const bad of [["assigned"], ["mention"], ["nope"], "comment", [1]]) expect((await put(s.cb, { muted: bad })).status, JSON.stringify(bad)).toBe(400);
  expect((await put(s.cb, { muted: ["risk"], extra: 1 })).status).toBe(400);
  expect((await api("GET", "/api/account/notify-prefs", { cookie: "" })).status).toBe(401);
  await put(s.cb, { muted: ["risk", "report", "risk"] });
  await put(s.cb, { muted: ["overdue"] });
  expect((await api("GET", "/api/account/notify-prefs", { cookie: s.cb })).body.muted).toEqual(["overdue"]);
  expect((await api("GET", "/api/account/notify-prefs", { cookie: s.ca })).body.muted).toEqual([]);
});

test("瀏覽器：帳號設定取消勾選會儲存，重新整理後保留", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cb.split("=")[1], url: APP }]);
  await page.goto("/settings");
  const box = page.getByLabel("任務有新留言", { exact: true });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByRole("status").filter({ hasText: "已儲存" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("任務有新留言", { exact: true })).not.toBeChecked();
  await expect(page.getByLabel("任務狀態變更", { exact: true })).toBeChecked();
  expect((await db.notificationMute.findMany({ where: { userId: s.b.id } })).map((m) => m.type)).toEqual(["comment"]);
});
