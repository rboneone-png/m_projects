import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const ADMIN = "admin-e2e@example.com";
async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}
const R = Math.random().toString(36).slice(2, 6).toUpperCase();
const csvOf = async (cookie: string, type: string) => (await fetch(`${APP}/api/mech/config-io?type=${type}`, { headers: { cookie } })).text();
const imp = (cookie: string, body: object) => api("POST", "/api/mech/config-io", { cookie, body });

test("API：匯出入關卡（以代號比對、更新與新增、前置關卡、錯誤列略過）；只有管理者", async () => {
  const admin = await adminCookie();
  await api("GET", "/api/mech/stages", { cookie: admin }); // 觸發預設資料
  await api("POST", "/api/mech/projects", { cookie: admin, body: { name: `種子${R}`, due: "2099-01-01" } });
  const plain = await loginCookie((await createUser()).email);
  expect((await fetch(`${APP}/api/mech/config-io?type=stages`, { headers: { cookie: plain } })).status).toBe(404);
  expect((await imp(plain, { type: "stages", csv: "代號,名稱\nG1,x", dryRun: true })).status).toBe(404);
  expect((await fetch(`${APP}/api/mech/config-io?type=stages`)).status).toBe(401);

  const before = await db.mechStage.findMany({ orderBy: { idx: "asc" } });
  const exp = await csvOf(admin, "stages");
  expect(exp).toContain("代號,名稱,關卡檢查點,目標,通過條件,簽核單位,預設天數,前置關卡");
  expect(exp).toContain(`${before[0].code},${before[0].name}`);
  const last = before[before.length - 1];
  try {
    const code = `X${R}`;
    const csv = `代號,名稱,目標,簽核單位,預設天數,前置關卡\n${before[0].code},改名${R},新目標,研發、品保,21,\n${code},新關卡${R},,,7,${before[0].code}\n,沒代號,,,,\n${before[1].code}x,壞天數,,,abc,\nZZ${R},壞前置,,,,不存在`;
    const dry = await imp(admin, { type: "stages", csv, dryRun: true });
    expect(dry.body).toMatchObject({ created: 1, updated: 1, dryRun: true });
    expect(dry.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5, 6]);
    expect((await db.mechStage.findUniqueOrThrow({ where: { idx: 0 } })).name).toBe(before[0].name); // 預覽不寫入

    expect((await imp(admin, { type: "stages", csv })).body).toMatchObject({ created: 1, updated: 1 });
    const s0 = await db.mechStage.findUniqueOrThrow({ where: { idx: 0 } });
    expect(s0).toMatchObject({ name: `改名${R}`, goal: "新目標", days: 21 });
    expect(JSON.parse(s0.signers)).toEqual(["研發", "品保"]);
    expect(s0.gate).toBe(before[0].gate); // 沒有的欄位不動
    const created = await db.mechStage.findUniqueOrThrow({ where: { idx: last.idx + 1 } });
    expect(created).toMatchObject({ code, name: `新關卡${R}`, days: 7, pre: "0" });
    expect(await db.mechStage.count()).toBe(before.length + 1); // 不刪除、不重排
  } finally {
    // 還原：刪掉新增的關卡、舊值寫回
    await db.mechStage.deleteMany({ where: { idx: { gt: last.idx } } });
    for (const s of before) await db.mechStage.update({ where: { idx: s.idx }, data: { name: s.name, goal: s.goal, signers: s.signers, days: s.days, pre: s.pre } });
  }
  expect((await imp(admin, { type: "stages", csv: "名稱\nx" })).status).toBe(400); // 缺代號欄
});

test("API：匯出入檢核模板（預覽、新增、取代全部；關卡可用代號或名稱；錯誤列略過；全部錯誤時保留原模板）", async () => {
  const admin = await adminCookie();
  await api("POST", "/api/mech/projects", { cookie: admin, body: { name: `種子2${R}`, due: "2099-01-01" } });
  const original = await csvOf(admin, "templates");
  expect(original).toContain("關卡,群組,檢核項目,部門,必要,適用等級");
  const count0 = await db.mechTemplate.count();
  const stage0 = await db.mechStage.findUniqueOrThrow({ where: { idx: 0 } });
  try {
    const csv = `關卡,群組,檢核項目,部門,必要,適用等級\n${stage0.code},規格,項目甲${R},研發,是,AB\n${stage0.name},規格,項目乙${R},品保,否,c\n不存在,g,x,,,\n${stage0.code},g,,,,\n${stage0.code},g,壞等級,,,Q\n${stage0.code},g,壞必要,,也許,A`;
    const dry = await imp(admin, { type: "templates", csv, mode: "replace", dryRun: true });
    expect(dry.body).toMatchObject({ created: 2, dryRun: true });
    expect(dry.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5, 6, 7]);
    expect(await db.mechTemplate.count()).toBe(count0); // 預覽不寫入

    expect((await imp(admin, { type: "templates", csv, mode: "append" })).body.created).toBe(2);
    expect(await db.mechTemplate.count()).toBe(count0 + 2);
    const b = await db.mechTemplate.findFirstOrThrow({ where: { text: `項目乙${R}` } });
    expect(b).toMatchObject({ stage: 0, req: false, grades: "C", dept: "品保" });

    expect((await imp(admin, { type: "templates", csv, mode: "replace" })).body.created).toBe(2);
    expect(await db.mechTemplate.count()).toBe(2);
    // 新專案用新模板
    const p = await api("POST", "/api/mech/projects", { cookie: admin, body: { name: `用新模板${R}`, grade: "A", due: "2099-01-01" } });
    expect((await db.mechCheck.findMany({ where: { projectId: p.body.id } })).map((c) => c.text)).toEqual([`項目甲${R}`]); // A 級只會套到適用 AB 的那一筆（另一筆只給 C 級）
    expect((await imp(admin, { type: "templates", csv: "關卡,檢核項目\n不存在,x", mode: "replace" })).status).toBe(400);
    expect(await db.mechTemplate.count()).toBe(2); // 失敗保留原模板
  } finally {
    expect((await imp(admin, { type: "templates", csv: original, mode: "replace" })).status).toBe(200);
  }
  expect(await db.mechTemplate.count()).toBe(count0); // 還原
  expect(await csvOf(admin, "templates")).toBe(original); // 匯出入來回一致
});

test("瀏覽器：設定頁管理者看得到匯入匯出；一般使用者看不到", async ({ page, context }) => {
  const admin = await adminCookie();
  await context.addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  await page.goto("/mech/settings");
  const box = page.getByTestId("config-io");
  await expect(box.getByRole("link", { name: "⬇️ 匯出關卡" })).toBeVisible();
  await expect(box.getByRole("link", { name: "⬇️ 匯出檢核模板" })).toBeVisible();
  await box.getByLabel("匯入類型").selectOption("stages");
  await box.getByLabel("設定 CSV 內容").fill("代號,名稱\nG1,預覽用");
  await box.getByRole("button", { name: "預覽" }).click();
  await expect(page.getByTestId("config-io-result")).toContainText("新增 0、更新 1、略過 0");

  await context.clearCookies();
  await context.addCookies([{ name: "session", value: (await loginCookie((await createUser()).email)).split("=")[1], url: APP }]);
  await page.goto("/mech/settings");
  await expect(page.getByTestId("config-io")).toHaveCount(0);
});
