import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, worker, fan, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "粉絲" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: { name: "關注專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: worker.id, role: "editor" }, { userId: fan.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const t = await db.task.create({ data: { projectId: p.id, title: "被關注的任務", assigneeId: worker.id } });
  return { P: p.id, T: t.id, owner, worker, fan, viewer, o: await loginCookie(owner.email), w: await loginCookie(worker.email), f: await loginCookie(fan.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const watch = (cookie: string | undefined, T: string, method: "PUT" | "DELETE") => api(method, `/api/tasks/${T}/watch`, { cookie });
const notes = async (userId: string) => (await db.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })).map((n) => n.message);

test("關注：成員（含檢視者）可關注／取消；非成員 404、未登入 401；重複關注不會壞", async () => {
  const s = await setup();
  expect((await watch(s.f, s.T, "PUT")).body).toEqual({ watching: true });
  expect((await watch(s.f, s.T, "PUT")).status).toBe(200);
  expect(await db.taskWatch.count({ where: { taskId: s.T } })).toBe(1);
  expect((await watch(s.v, s.T, "PUT")).status).toBe(200); // 檢視者也能關注
  expect((await watch(s.x, s.T, "PUT")).status).toBe(404);
  expect((await watch(undefined, s.T, "PUT")).status).toBe(401);
  expect((await watch(s.f, s.T, "DELETE")).body).toEqual({ watching: false });
  expect(await db.taskWatch.count({ where: { taskId: s.T, userId: s.fan.id } })).toBe(0);
  expect(await db.taskWatch.count({ where: { taskId: s.T, userId: s.viewer.id } })).toBe(1); // 只影響自己
  expect((await watch(s.f, s.T, "DELETE")).status).toBe(200); // 沒關注也能取消
});

test("關注的人收到狀態變更與留言通知；負責人只收到一則；沒關注的不會收到；操作者自己不收", async () => {
  const s = await setup();
  await watch(s.f, s.T, "PUT");

  await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.o, body: { status: "in_progress" } });
  expect(await notes(s.fan.id)).toEqual(["老闆 把你關注的任務「被關注的任務」改成「進行中」"]);
  expect(await notes(s.worker.id)).toEqual(["老闆 把你負責的任務「被關注的任務」改成「進行中」"]); // 負責人不會多收一則
  expect(await notes(s.viewer.id)).toEqual([]);

  await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.o, body: { body: "進度如何？" } });
  expect((await notes(s.fan.id)).at(-1)).toBe("老闆 在任務「被關注的任務」留言：進度如何？");

  // 關注者自己改狀態：不通知自己
  const before = (await notes(s.fan.id)).length;
  await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.f, body: { status: "done" } });
  expect((await notes(s.fan.id)).length).toBe(before);
  expect((await notes(s.worker.id)).at(-1)).toBe("粉絲 把你負責的任務「被關注的任務」改成「完成」");

  // 取消關注後不再收到
  await watch(s.f, s.T, "DELETE");
  await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.o, body: { status: "todo" } });
  expect((await notes(s.fan.id)).length).toBe(before);
});

test("沒有負責人的任務：關注者仍然收到狀態變更通知", async () => {
  const s = await setup();
  const t = await db.task.create({ data: { projectId: s.P, title: "沒人負責" } });
  await watch(s.f, t.id, "PUT");
  await api("PATCH", `/api/tasks/${t.id}`, { cookie: s.o, body: { status: "done" } });
  expect(await notes(s.fan.id)).toEqual(["老闆 把你關注的任務「沒人負責」改成「完成」"]);
});

test("瀏覽器：任務詳情按關注／取消；重新整理後狀態還在；檢視者也有按鈕", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  const btn = page.getByRole("button", { name: /關注這個任務|已關注/ });
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await btn.click();
  await expect(page.getByRole("button", { name: "👁 已關注（點一下取消）" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "👁 已關注（點一下取消）" })).toBeVisible();
  await page.getByRole("button", { name: "👁 已關注（點一下取消）" }).click();
  await expect(page.getByRole("button", { name: "👁 關注這個任務" })).toBeVisible();
  expect(await db.taskWatch.count({ where: { taskId: s.T, userId: s.viewer.id } })).toBe(0);
});
