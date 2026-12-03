import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { addDays, autoPlan, cascade, cascadeStages, diffDays, effectivePre, findCycle } from "../src/lib/mech/plan";

test("排程純函式：日期運算、順延、循環偵測、自動排程", () => {
  expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
  expect(diffDays("2026-01-01", "2026-01-11")).toBe(10);
  const tasks = [
    { id: "a", s: "2026-01-01", e: "2026-01-10", pre: [] as string[] },
    { id: "b", s: "2026-01-05", e: "2026-01-07", pre: ["a"] }, // 開始早於 a 結束 → 順延到 01-11，長度 2 天
    { id: "c", s: "2026-01-08", e: "2026-01-09", pre: ["b"] },
  ];
  expect(cascade(tasks, "a")).toBe(2);
  expect(tasks[1]).toMatchObject({ s: "2026-01-11", e: "2026-01-13" });
  expect(tasks[2]).toMatchObject({ s: "2026-01-14", e: "2026-01-15" });
  expect(findCycle([{ id: "a", pre: ["b"] }, { id: "b", pre: ["a"] }])).not.toBeNull();
  expect(findCycle([{ id: "a", pre: ["a"] }])).not.toBeNull();
  expect(findCycle([{ id: "a", pre: [] }, { id: "b", pre: ["a"] }])).toBeNull();

  const applicable = [0, 2, 3];
  expect(effectivePre("", 2, applicable)).toEqual([0]); // 沒設定 → 前一個有項目的關卡
  expect(effectivePre("0,3", 2, applicable)).toEqual([0, 3]);
  const plan = autoPlan(applicable, () => 10, (i) => effectivePre("", i, applicable), "2026-03-01");
  expect(plan[0]).toEqual({ s: "2026-03-01", e: "2026-03-10" });
  expect(plan[2]).toEqual({ s: "2026-03-11", e: "2026-03-20" });
  plan[0] = { s: "2026-03-01", e: "2026-03-30" };
  expect(cascadeStages(plan, (i) => effectivePre("", i, applicable), applicable, 0)).toBe(2);
  expect(plan[2].s).toBe("2026-03-31");
});

const R = Math.random().toString(36).slice(2, 6);
const MING = `阿明${R}`;
async function setup(extra: object = {}) {
  const u = await createUser({ name: "排程者" });
  const cookie = await loginCookie(u.email);
  const r = await api("POST", "/api/mech/projects", { cookie, body: { name: `排程案${R}`, grade: "B", pm: MING, owner: MING, start: "2027-01-01", due: "2027-03-31", ...extra } });
  return { u, cookie, pid: r.body.id as string };
}

test("API：工作項目整份儲存（驗證、前置循環、結束早於開始）與關卡計畫；人員改名連動、移除改派", async () => {
  const s = await setup();
  const putTasks = (tasks: unknown[]) => api("PUT", `/api/mech/projects/${s.pid}/tasks`, { cookie: s.cookie, body: { tasks } });
  const a = { id: `ta${R}`, name: "設計", s: "2027-01-01", e: "2027-01-10", owner: MING, done: false, pre: [] };
  const b = { id: `tb${R}`, name: "試作", s: "2027-01-11", e: "2027-01-20", owner: "", done: false, pre: [`ta${R}`, "不存在", `tb${R}`] };
  expect((await putTasks([a, b])).status).toBe(200);
  const rows = await db.mechTask.findMany({ where: { projectId: s.pid }, orderBy: { order: "asc" } });
  expect(rows.map((r) => r.name)).toEqual(["設計", "試作"]);
  expect(rows[1].pre).toBe(`ta${R}`); // 不存在與自己都被濾掉
  expect((await putTasks([{ ...a, pre: [`tb${R}`] }, b])).status).toBe(400); // 循環
  expect((await putTasks([{ ...a, e: "2026-12-31" }])).status).toBe(400); // 結束早於開始
  expect((await putTasks([{ ...a, name: "" }])).status).toBe(400);
  expect((await putTasks([a, a])).status).toBe(400); // id 重複
  expect((await db.mechTask.count({ where: { projectId: s.pid } }))).toBe(2); // 失敗不動資料

  const putPlan = (plan: object) => api("PUT", `/api/mech/projects/${s.pid}/plan`, { cookie: s.cookie, body: { plan } });
  expect((await putPlan({ 0: { s: "2027-01-01", e: "2027-01-31" } })).status).toBe(200);
  expect(JSON.parse((await db.mechProject.findUniqueOrThrow({ where: { id: s.pid } })).plan)).toEqual({ 0: { s: "2027-01-01", e: "2027-01-31" } });
  expect((await putPlan({ 0: { s: "2027-02-01", e: "2027-01-01" } })).status).toBe(400);
  expect((await putPlan({ x: { s: "", e: "" } })).status).toBe(400);

  // 人員：專案建立時自動加入名單；改名連動；移除可改派
  const ming = await db.mechPerson.findUniqueOrThrow({ where: { name: MING } });
  const hua = (await api("POST", "/api/mech/people", { cookie: s.cookie, body: { name: `阿華${R}`, dept: "研發" } })).body.id as string;
  expect((await api("POST", "/api/mech/people", { cookie: s.cookie, body: { name: `阿華${R}` } })).status).toBe(409);
  expect((await api("PATCH", `/api/mech/people/${ming.id}`, { cookie: s.cookie, body: { name: `小明${R}` } })).status).toBe(200);
  const p = await db.mechProject.findUniqueOrThrow({ where: { id: s.pid } });
  expect([p.pm, p.owner]).toEqual([`小明${R}`, `小明${R}`]);
  expect((await db.mechTask.findFirstOrThrow({ where: { id: `ta${R}` } })).owner).toBe(`小明${R}`);
  expect((await api("DELETE", `/api/mech/people/${ming.id}?reassign=${encodeURIComponent(`阿華${R}`)}`, { cookie: s.cookie })).status).toBe(200);
  const p2 = await db.mechProject.findUniqueOrThrow({ where: { id: s.pid } });
  expect([p2.pm, p2.owner]).toEqual([`阿華${R}`, `阿華${R}`]);
  expect(await db.mechPerson.count({ where: { name: `小明${R}` } })).toBe(0);
  void hua;
});

test("瀏覽器：甘特圖展開、拖曳色條存回日期；人力負荷顯示超載；專案詳情可新增工作項目與自動排程", async ({ page }) => {
  const s = await setup({ name: `甘特案${R}` });
  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);

  // 專案詳情：自動排程 + 新增工作項目
  await page.goto(`/mech/${s.pid}`);
  await page.getByRole("button", { name: "依關連自動排程" }).click();
  await expect(page.getByTestId("plan-row").first().getByLabel(/開始日/)).toHaveValue("2027-01-01");
  await page.getByRole("button", { name: "＋ 新增工作項目" }).click();
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await expect.poll(() => db.mechTask.count({ where: { projectId: s.pid } })).toBe(1);

  // 甘特圖
  await page.goto("/mech/gantt");
  await page.getByLabel("人員", { exact: true }).selectOption(MING); // 只留這個人的案子，避免其他測試的資料把色條擠出畫面
  const proj = page.getByTestId("gantt-project").filter({ hasText: `甘特案${R}` });
  const bar = proj.getByTestId("bar-project");
  await expect(bar).toHaveAttribute("data-s", "2027-01-01");
  await proj.getByRole("button", { name: "展開關卡與工作項目" }).click();
  await expect(proj.getByTestId("bar-stage").first()).toBeVisible();
  await expect(proj.getByTestId("bar-task")).toHaveCount(1);

  // 拖曳整條專案色條（月檢視 5px/天）：右移 50px ≈ 10 天
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2, { steps: 3 });
  await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await db.mechProject.findUniqueOrThrow({ where: { id: s.pid } })).start).toBe("2027-01-11");
  expect((await db.mechProject.findUniqueOrThrow({ where: { id: s.pid } })).due).toBe("2027-04-10");

  // 人力負荷：同一人當 6 個案子的 PM 與負責人 → 12 > 5 超載
  for (let i = 0; i < 5; i++) await api("POST", "/api/mech/projects", { cookie: s.cookie, body: { name: `多案${i}`, pm: MING, owner: MING, due: "2027-06-01" } });
  await page.goto("/mech/workload");
  const row = page.getByTestId("person-row").filter({ has: page.getByLabel(`${MING} 姓名`) });
  await expect(row.getByTestId("person-state")).toHaveText("超載");
  await expect(row.getByTestId("person-total")).toHaveText("12");
});
