import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { parseDateOnly } from "../src/lib/dates";

async function setup() {
  const [owner, editor, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "客戶專案", description: "內部說明不外流", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  const label = await db.label.create({ data: { projectId: p.id, name: "前端", color: "blue" } });
  const t1 = await db.task.create({
    data: { projectId: p.id, title: "公開的任務", description: "機密描述不可外流", priority: "high", assigneeId: editor.id, dueDate: parseDateOnly("2027-03-05")!, labels: { create: { labelId: label.id } } },
  });
  await db.task.create({ data: { projectId: p.id, title: "已完成的任務", status: "done" } });
  await db.comment.create({ data: { taskId: t1.id, authorId: owner.id, body: "機密留言不可外流" } });
  const other = await db.project.create({ data: { name: "另一個專案", members: { create: { userId: owner.id, role: "owner" } } } });
  await db.task.create({ data: { projectId: other.id, title: "別專案的任務" } });
  return { P: p.id, other: other.id, owner, editor, o: await loginCookie(owner.email), e: await loginCookie(editor.email), x: await loginCookie(outsider.email) };
}
const share = (cookie: string | undefined, P: string, method: "GET" | "POST" | "DELETE") => api(method, `/api/projects/${P}/share`, { cookie });

test("管理分享連結：只有擁有者；開啟、重新產生（舊的失效）、關閉", async () => {
  const s = await setup();
  expect((await share(s.o, s.P, "GET")).body).toEqual({ path: null });
  expect((await share(s.e, s.P, "POST")).status).toBe(403);
  expect((await share(s.e, s.P, "GET")).status).toBe(403);
  expect((await share(s.x, s.P, "POST")).status).toBe(404);
  expect((await share(undefined, s.P, "POST")).status).toBe(401);

  const first = (await share(s.o, s.P, "POST")).body.path as string;
  expect(first).toMatch(/^\/share\/[A-Za-z0-9_-]{43}$/);
  expect((await share(s.o, s.P, "GET")).body.path).toBe(first);
  expect((await fetch(APP + first)).status).toBe(200); // 沒登入也能開

  const second = (await share(s.o, s.P, "POST")).body.path as string;
  expect(second).not.toBe(first);
  expect((await fetch(APP + first)).status).toBe(404);
  expect((await fetch(APP + second)).status).toBe(200);

  expect((await share(s.e, s.P, "DELETE")).status).toBe(403);
  expect((await share(s.o, s.P, "DELETE")).body).toEqual({ path: null });
  expect((await fetch(APP + second)).status).toBe(404);
});

test("分享頁：不用登入就能看看板；只含標題、優先級、截止日、負責人與標籤；不外流描述、留言、Email；別專案的任務不會出現", async ({ page }) => {
  const s = await setup();
  const path = (await share(s.o, s.P, "POST")).body.path as string;

  const html = await (await fetch(APP + path)).text();
  for (const secret of ["機密描述不可外流", "機密留言不可外流", "內部說明不外流", "別專案的任務", s.editor.email, s.owner.email]) expect(html).not.toContain(secret);
  expect(html).toContain("noindex");
  expect(html).toContain("no-referrer");

  await page.goto(path); // 全新的瀏覽器：沒有任何 cookie
  await expect(page.getByRole("heading", { name: "客戶專案" })).toBeVisible();
  await expect(page.getByText("唯讀分享 · 已完成 1/2")).toBeVisible();
  const card = page.getByTestId("share-card").filter({ hasText: "公開的任務" });
  await expect(card).toContainText("優先 高");
  await expect(card).toContainText("@阿工");
  await expect(card).toContainText("2027-03-05");
  await expect(card.getByRole("list", { name: "標籤" })).toHaveText("前端");
  await expect(page.getByRole("region", { name: "完成" }).getByTestId("share-card")).toHaveText(/已完成的任務/);
  await expect(page.getByRole("link")).toHaveCount(1); // 只有左上角的網站名稱，沒有任何可點進任務的連結
  await expect(page.getByRole("button")).toHaveText(["🌓"]); // 唯一的按鈕是外觀切換，沒有任何會修改資料的操作
});

test("分享頁：亂猜的代碼、格式不合的代碼一律 404；專案刪除後連結失效", async () => {
  const s = await setup();
  for (const t of ["abc", "x".repeat(43), "../../etc/passwd", "a".repeat(200)]) expect((await fetch(`${APP}/share/${encodeURIComponent(t)}`)).status, t).toBe(404);
  const path = (await share(s.o, s.other, "POST")).body.path as string;
  expect((await fetch(APP + path)).status).toBe(200);
  await api("DELETE", `/api/projects/${s.other}`, { cookie: s.o });
  expect((await fetch(APP + path)).status).toBe(404);
});

test("瀏覽器：專案設定開啟分享、顯示完整連結、重新產生、關閉", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/settings`);
  const sec = page.getByRole("region", { name: "公開分享" });
  await sec.getByRole("button", { name: "開啟公開分享" }).click();
  const input = sec.getByLabel("分享連結");
  await expect(input).toHaveValue(new RegExp(`^${APP}/share/[A-Za-z0-9_-]{43}$`));
  const first = await input.inputValue();
  expect((await fetch(first)).status).toBe(200);

  page.on("dialog", (d) => d.accept());
  await sec.getByRole("button", { name: "重新產生" }).click();
  await expect(input).not.toHaveValue(first);
  expect((await fetch(first)).status).toBe(404);
  await page.reload();
  await expect(page.getByRole("region", { name: "公開分享" }).getByLabel("分享連結")).toBeVisible();
  await page.getByRole("region", { name: "公開分享" }).getByRole("button", { name: "關閉分享" }).click();
  await expect(page.getByRole("region", { name: "公開分享" }).getByRole("button", { name: "開啟公開分享" })).toBeVisible();
});
