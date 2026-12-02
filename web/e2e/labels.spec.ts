import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { matchTask, parseFilter } from "../src/lib/taskFilter";

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Eddie" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: { name: "標籤專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } },
  });
  const other = await db.project.create({ data: { name: "別的專案", members: { create: [{ userId: owner.id, role: "owner" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "任務甲" } });
  return { P: p.id, other: other.id, T: t.id, o: await loginCookie(owner.email), e: await loginCookie(editor.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const mk = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/labels`, { cookie, body });
const setLabels = (cookie: string, T: string, labelIds: string[]) => api("PATCH", `/api/tasks/${T}`, { cookie, body: { labelIds } });
const names = async (T: string) => (await db.taskLabel.findMany({ where: { taskId: T }, include: { label: true } })).map((l) => l.label.name).sort();

test("篩選純函式：標籤", () => {
  const f = parseFilter(new URLSearchParams("label=abc"));
  expect(f.label).toBe("abc");
  const t = { title: "x", status: "todo", priority: "low", assigneeId: null, dueDate: null };
  expect(matchTask({ ...t, labelIds: ["abc", "d"] }, f, "u")).toBe(true);
  expect(matchTask({ ...t, labelIds: ["d"] }, f, "u")).toBe(false);
  expect(matchTask(t, f, "u")).toBe(false);
});

test.describe("標籤 API", () => {
  test("新增、列表、改名換色、刪除；編輯者可、檢視者只能看、非成員 404", async () => {
    const s = await setup();
    const r = await mk(s.e, s.P, { name: "前端", color: "blue" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: "前端", color: "blue" });
    expect((await mk(s.v, s.P, { name: "x", color: "red" })).status).toBe(403);
    expect((await mk(s.x, s.P, { name: "x", color: "red" })).status).toBe(404);
    expect((await api("GET", `/api/projects/${s.P}/labels`, { cookie: s.v })).body.labels).toHaveLength(1);
    expect((await api("GET", `/api/projects/${s.P}/labels`, { cookie: s.x })).status).toBe(404);

    const id = r.body.id as string;
    expect((await api("PATCH", `/api/projects/${s.P}/labels/${id}`, { cookie: s.o, body: { name: "後端", color: "green" } })).body).toMatchObject({ name: "後端", color: "green" });
    expect((await api("PATCH", `/api/projects/${s.P}/labels/${id}`, { cookie: s.v, body: { name: "z" } })).status).toBe(403);
    // 別的專案的標籤 ID 不能拿來操作
    expect((await api("PATCH", `/api/projects/${s.other}/labels/${id}`, { cookie: s.o, body: { name: "z" } })).status).toBe(404);
    expect((await api("DELETE", `/api/projects/${s.other}/labels/${id}`, { cookie: s.o })).status).toBe(404);
    expect((await api("DELETE", `/api/projects/${s.P}/labels/${id}`, { cookie: s.o })).status).toBe(200);
    expect(await db.label.count({ where: { projectId: s.P } })).toBe(0);
  });

  test("輸入檢查：名稱、顏色、同名、數量上限", async () => {
    const s = await setup();
    expect((await mk(s.o, s.P, { name: "", color: "red" })).status).toBe(400);
    expect((await mk(s.o, s.P, { name: "a".repeat(31), color: "red" })).status).toBe(400);
    expect((await mk(s.o, s.P, { name: "ok", color: "pink" })).status).toBe(400);
    expect((await mk(s.o, s.P, { name: "ok", color: "red", extra: 1 })).status).toBe(400);
    expect((await mk(s.o, s.P, { name: "重複", color: "red" })).status).toBe(200);
    const dup = await mk(s.o, s.P, { name: "重複", color: "blue" });
    expect(dup.status).toBe(400);
    expect(dup.body.error).toBe("這個專案已經有同名的標籤");
    expect((await mk(s.o, s.other, { name: "重複", color: "red" })).status).toBe(200); // 不同專案可同名
    await db.label.createMany({ data: Array.from({ length: 29 }, (_, i) => ({ projectId: s.P, name: `L${i}` })) });
    expect((await mk(s.o, s.P, { name: "第三十一個", color: "red" })).status).toBe(400);
  });

  test("貼到任務：記活動、最多 5 個、不能用別專案的標籤、刪標籤會從任務移除", async () => {
    const s = await setup();
    const a = (await mk(s.o, s.P, { name: "A", color: "red" })).body.id as string;
    const b = (await mk(s.o, s.P, { name: "B", color: "blue" })).body.id as string;
    const foreign = (await mk(s.o, s.other, { name: "外", color: "red" })).body.id as string;

    expect((await setLabels(s.e, s.T, [a, b])).status).toBe(200);
    expect(await names(s.T)).toEqual(["A", "B"]);
    expect(await db.taskActivity.findFirst({ where: { taskId: s.T, field: "labels" } })).toMatchObject({ fromValue: null, toValue: "A、B" });
    await setLabels(s.e, s.T, [a, b]); // 沒變 → 不再記活動
    expect(await db.taskActivity.count({ where: { taskId: s.T, field: "labels" } })).toBe(1);
    await setLabels(s.e, s.T, [b]);
    expect(await db.taskActivity.findFirst({ where: { taskId: s.T, field: "labels" }, orderBy: { createdAt: "desc" } })).toMatchObject({ fromValue: "A、B", toValue: "B" });

    expect((await setLabels(s.v, s.T, [])).status).toBe(403);
    expect((await setLabels(s.e, s.T, [foreign])).status).toBe(400);
    expect((await setLabels(s.e, s.T, ["不存在"])).status).toBe(400);
    expect((await setLabels(s.e, s.T, Array(6).fill(a))).status).toBe(400);
    expect(await names(s.T)).toEqual(["B"]);

    await api("DELETE", `/api/projects/${s.P}/labels/${b}`, { cookie: s.o });
    expect(await names(s.T)).toEqual([]);
    expect((await setLabels(s.e, s.T, [])).status).toBe(200);
  });

  test("刪除任務或專案：關聯一併清掉", async () => {
    const s = await setup();
    const a = (await mk(s.o, s.P, { name: "A", color: "red" })).body.id as string;
    await setLabels(s.o, s.T, [a]);
    await api("DELETE", `/api/tasks/${s.T}`, { cookie: s.o });
    expect(await db.taskLabel.count({ where: { labelId: a } })).toBe(0);
    expect(await db.label.count({ where: { id: a } })).toBe(1);
  });
});

test("瀏覽器：任務詳情新增標籤並套用 → 看板顯示並可篩選 → 檢視者只能看", async ({ page, browser }) => {
  const s = await setup();
  await db.task.create({ data: { projectId: s.P, title: "任務乙" } });
  await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  const sec = page.getByRole("region", { name: "標籤" });
  await sec.getByLabel("新標籤名稱").fill("緊急");
  await sec.getByLabel("標籤顏色").selectOption("red");
  await sec.getByRole("button", { name: "新增並套用" }).click();
  await expect(sec.getByRole("button", { name: "✓ 緊急" })).toHaveAttribute("aria-pressed", "true");
  expect(await names(s.T)).toEqual(["緊急"]);
  await expect(page.getByText("把標籤設為 緊急")).toBeVisible();

  await sec.getByRole("button", { name: "✓ 緊急" }).click();
  await expect(sec.getByRole("button", { name: "緊急" })).toHaveAttribute("aria-pressed", "false");
  await sec.getByRole("button", { name: "緊急" }).click();
  await expect(sec.getByRole("button", { name: "✓ 緊急" })).toBeVisible();

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("card")).toHaveCount(2);
  await expect(page.getByTestId("card").filter({ hasText: "任務甲" }).getByRole("list", { name: "標籤" })).toHaveText("緊急");
  await page.getByRole("combobox", { name: "標籤" }).selectOption({ label: "緊急" });
  await expect(page.getByTestId("card")).toHaveCount(1);
  await expect(page.getByTestId("filter-count")).toHaveText("符合 1 / 2 個任務");
  expect(page.url()).toContain("label=");

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const vp = await ctx.newPage();
  await vp.goto(`${APP}/projects/${s.P}/tasks/${s.T}`);
  await expect(vp.getByRole("region", { name: "標籤" })).toHaveText(/緊急/);
  await expect(vp.getByRole("button", { name: /緊急/ })).toHaveCount(0);
  await expect(vp.getByLabel("新標籤名稱")).toHaveCount(0);
  await ctx.close();
});
