import { expect, test } from "@playwright/test";
import { APP, adminCookie, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const R = Math.random().toString(36).slice(2, 7); // 每個測試各用一組名稱，避免互相干擾
  const [alice, bob, carl] = await Promise.all([createUser({ name: `甲${R}` }), createUser({ name: `乙${R}` }), createUser({ name: `丙${R}` })]);
  const ck = { alice: await loginCookie(alice.email), bob: await loginCookie(bob.email), carl: await loginCookie(carl.email), admin: await adminCookie() };
  // 甲建立的案子（PM 乙）；丙不相關
  const created = await api("POST", "/api/mech/projects", { cookie: ck.alice, body: { name: `甲案${R}`, grade: "B", pm: `乙${R}`, owner: "", due: "2099-01-01" } });
  const own = await api("POST", "/api/mech/projects", { cookie: ck.carl, body: { name: `丙案${R}`, grade: "A", pm: `丙${R}`, owner: `丙${R}`, due: "2000-01-01" } });
  const change = await api("POST", "/api/mech/changes", { cookie: ck.alice, body: { projectId: created.body.id, by: "甲", content: `變更${R}`, reason: "r", days: 1, cost: 1, remold: "否" } });
  return { R, alice, bob, carl, ck, P: created.body.id as string, Q: own.body.id as string, CH: change.body.id as string };
}

test("API：非管理者只能存取和自己有關（PM／負責人／工作項目負責人／建立者）的專案；其他人 404；管理者全部", async () => {
  const s = await setup();
  const R = s.R;
  const get = (cookie: string, path: string, method = "GET", body?: object) => api(method, path, { cookie, body });
  // 建立者（甲）與 PM（乙）看得到，丙看不到（含各子資源）
  for (const who of ["alice", "bob", "admin"] as const) {
    expect((await get(s.ck[who], `/api/mech/projects/${s.P}/export`)).status).toBe(200);
  }
  for (const [method, path, body] of [
    ["GET", `/api/mech/projects/${s.P}/export`],
    ["PATCH", `/api/mech/projects/${s.P}`, { note: "駭" }],
    ["POST", `/api/mech/projects/${s.P}/logs`, { text: "x" }],
    ["POST", `/api/mech/projects/${s.P}/duplicate`],
    ["PUT", `/api/mech/projects/${s.P}/plan`, { plan: {} }],
    ["PUT", `/api/mech/projects/${s.P}/tasks`, { tasks: [] }],
  ] as const) {
    expect((await get(s.ck.carl, path, method, body as object | undefined)).status, `${method} ${path}`).toBe(404);
  }
  expect((await get(s.ck.carl, "/api/mech/changes", "POST", { projectId: s.P, by: "丙", content: "c", reason: "r" })).status).toBe(404);
  expect((await get(s.ck.carl, `/api/mech/changes/${s.CH}`, "PATCH", { status: "已核准" })).status).toBe(404);
  expect((await get(s.ck.carl, `/api/mech/changes/${s.CH}`, "DELETE")).status).toBe(404);
  expect((await get(s.ck.bob, `/api/mech/changes/${s.CH}`, "PATCH", { approver: "乙" })).status).toBe(200); // PM 乙可以

  // 工作項目負責人也算有關
  await db.mechTask.create({ data: { projectId: s.Q, name: "分工", s: "2099-01-01", e: "2099-01-02", owner: `乙${R}`, order: 0 } });
  expect((await get(s.ck.bob, `/api/mech/projects/${s.Q}/export`)).status).toBe(200);
  expect((await get(s.ck.alice, `/api/mech/projects/${s.Q}/export`)).status).toBe(404);
  expect((await get(s.ck.admin, `/api/mech/projects/${s.Q}/export`)).status).toBe(200);
});

test("API：匯出只含看得到的專案；匯入只有管理者", async () => {
  const s = await setup();
  const R = s.R;
  const csv = async (cookie: string, type: string) => (await fetch(`${APP}/api/mech/export?type=${type}`, { headers: { cookie } })).text();
  const carl = await csv(s.ck.carl, "projects");
  expect(carl).toContain(`丙案${R}`);
  expect(carl).not.toContain(`甲案${R}`);
  expect(await csv(s.ck.carl, "changes")).not.toContain(`變更${R}`);
  expect(await csv(s.ck.bob, "changes")).toContain(`變更${R}`);
  const all = await csv(s.ck.admin, "projects");
  expect(all).toContain(`丙案${R}`);
  expect(all).toContain(`甲案${R}`);

  expect((await api("POST", "/api/mech/import", { cookie: s.ck.alice, body: { csv: "專案名稱\nx", dryRun: true } })).status).toBe(404);
  expect((await api("POST", "/api/mech/import-legacy", { cookie: s.ck.alice, body: { data: {}, dryRun: true } })).status).toBe(404);
});

test("瀏覽器：看板／總覽／變更申請只列自己的專案；他人的案子詳情 404；人力負荷只有自己；管理者看全部", async ({ page, context }) => {
  const s = await setup();
  const R = s.R;
  const as = async (cookie: string) => {
    await context.clearCookies();
    await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  };

  await as(s.ck.carl);
  await page.goto("/mech");
  await expect(page.getByTestId("mech-card").filter({ hasText: `丙案${R}` })).toHaveCount(1);
  await expect(page.getByTestId("mech-card").filter({ hasText: `甲案${R}` })).toHaveCount(0);
  const res = await page.goto(`/mech/${s.P}`);
  expect(res?.status()).toBe(404);
  await page.goto("/mech/changes");
  await expect(page.getByTestId("change-row").filter({ hasText: `變更${R}` })).toHaveCount(0);
  await page.goto("/mech/workload");
  await expect(page.getByTestId("person-row")).toHaveCount(1);
  await expect(page.getByTestId("person-row")).toContainText(`丙${R}`);
  await page.goto("/mech/data");
  await expect(page.getByTestId("import-admin-only")).toBeVisible();

  // PM 乙：看得到甲建立、自己當 PM 的案子與其變更單
  await as(s.ck.bob);
  await page.goto("/mech");
  await expect(page.getByTestId("mech-card").filter({ hasText: `甲案${R}` })).toHaveCount(1);
  expect((await page.goto(`/mech/${s.P}`))?.status()).toBe(200);
  await page.goto("/mech/changes");
  await expect(page.getByTestId("change-row").filter({ hasText: `變更${R}` })).toHaveCount(1);

  // 管理者：全部、看得到所有人的人力負荷與匯入
  await as(s.ck.admin);
  await page.goto("/mech");
  await expect(page.getByTestId("mech-card").filter({ hasText: `甲案${R}` })).toHaveCount(1);
  await expect(page.getByTestId("mech-card").filter({ hasText: `丙案${R}` })).toHaveCount(1);
  await page.goto("/mech/workload");
  expect(await page.getByTestId("person-row").count()).toBeGreaterThan(2);
  await page.goto("/mech/data");
  await expect(page.getByRole("region", { name: "匯入", exact: true })).toBeVisible();
});
