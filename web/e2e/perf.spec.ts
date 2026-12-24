import { expect, test } from "@playwright/test";
import { APP, adminCookie, api, createUser, loginCookie } from "./helpers";

const rnd = () => Math.random().toString(36).slice(2, 7);
const setRole = (admin: string, userId: string, role: string) => api("PUT", "/api/perf/access", { cookie: admin, body: { userId, role } });

async function setup() {
  const r = rnd();
  const [mgr, rater, rater2, emp, nobody] = await Promise.all(["管理", "評核", "路人評", "員工", "無權"].map((n) => createUser({ name: `${n}${r}` })));
  const admin = await adminCookie();
  await Promise.all([setRole(admin, mgr.id, "manager"), setRole(admin, rater.id, "rater"), setRole(admin, rater2.id, "rater"), setRole(admin, emp.id, "self")]);
  const [cm, cr, cr2, ce, cn] = await Promise.all([mgr, rater, rater2, emp, nobody].map((u) => loginCookie(u.email)));
  return { r, admin, mgr, rater, rater2, emp, nobody, cm, cr, cr2, ce, cn };
}

test("權限：沒設定＝完全看不到；只有全站管理者能設定；各角色能做的事不同", async () => {
  const s = await setup();
  // 沒有權限：所有 API 與頁面都像不存在
  for (const [m, p] of [["GET", "/api/perf/reviews"], ["GET", "/api/perf/templates"], ["GET", "/api/perf/access"]] as const) expect((await api(m, p, { cookie: s.cn })).status).toBe(404);
  expect((await fetch(`${APP}/perf`, { headers: { cookie: s.cn } })).status).toBe(404);
  // 績效管理者自己不能改權限
  expect((await setRole(s.cm, s.nobody.id, "manager")).status).toBe(404);
  expect((await api("GET", "/api/perf/access", { cookie: s.admin })).body.find((u: { id: string }) => u.id === s.rater.id).role).toBe("rater");
  expect((await setRole(s.admin, s.nobody.id, "亂填")).status).toBe(400);
  // 評核人／本人只能看評核，不能碰範本與建立
  expect((await api("GET", "/api/perf/templates", { cookie: s.cr })).status).toBe(403);
  expect((await api("POST", "/api/perf/templates", { cookie: s.ce, body: { name: "x" } })).status).toBe(403);
  expect((await api("POST", "/api/perf/reviews", { cookie: s.cr, body: { templateId: "x", employeeId: s.emp.id, period: "2026" } })).status).toBe(403);
  expect((await api("GET", "/api/perf/people", { cookie: s.cr })).status).toBe(403);
  expect((await api("GET", "/api/perf/people", { cookie: s.cm })).status).toBe(200);
  // 收回權限後立刻看不到
  await setRole(s.admin, s.emp.id, "none");
  expect((await api("GET", "/api/perf/reviews", { cookie: s.ce })).status).toBe(404);
});

test("評核項目：載入預設範本、新增／修改／排序／刪除、佔比驗證、等第對照", async () => {
  const s = await setup();
  const mk = await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `範本${s.r}` } });
  expect(mk.status).toBe(201);
  expect((await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `範本${s.r}` } })).status).toBe(409);
  const tid = mk.body.id as string;
  const item = (body: object) => api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body });
  const a = await item({ dimension: "構面甲", name: "項目A", weight: 0.6 });
  const b = await item({ dimension: "構面甲", name: "項目B", weight: 0.4 });
  expect(a.status).toBe(201);
  expect((await item({ dimension: "構面甲", name: "項目A", weight: 0.1 })).status).toBe(409); // 同構面同名
  expect((await item({ dimension: "構面甲", name: "太大", weight: 1.5 })).status).toBe(400);
  expect((await item({ dimension: "", name: "沒構面", weight: 0.1 })).status).toBe(400);
  const get = async () => (await api("GET", `/api/perf/templates/${tid}`, { cookie: s.cm })).body;
  expect((await get()).items.map((i: { name: string }) => i.name)).toEqual(["項目A", "項目B"]);
  await api("PATCH", `/api/perf/templates/${tid}/items/${b.body.id}`, { cookie: s.cm, body: { move: "up" } });
  expect((await get()).items.map((i: { name: string }) => i.name)).toEqual(["項目B", "項目A"]);
  await api("PATCH", `/api/perf/templates/${tid}/items/${a.body.id}`, { cookie: s.cm, body: { weight: 0.5, std5: "全達成" } });
  expect((await get()).items.find((i: { name: string }) => i.name === "項目A")).toMatchObject({ weight: 0.5, std5: "全達成" });
  // 等第：要有 0、不能重複
  const g = (grades: object) => api("PATCH", `/api/perf/templates/${tid}`, { cookie: s.cm, body: { grades } });
  expect((await g([{ min: 50, label: "及格" }])).status).toBe(400);
  expect((await g([{ min: 0, label: "A" }, { min: 0, label: "B" }])).status).toBe(400);
  expect((await g([{ min: 0, label: "不及格" }, { min: 60, label: "及格" }])).status).toBe(200);
  expect((await get()).grades).toEqual([{ min: 0, label: "不及格" }, { min: 60, label: "及格" }]);
  await api("DELETE", `/api/perf/templates/${tid}/items/${a.body.id}`, { cookie: s.cm });
  expect((await get()).items).toHaveLength(1);

  // 預設範本：三份、佔比各 100%；重複載入不覆蓋
  const def = await api("POST", "/api/perf/templates/defaults", { cookie: s.cm });
  expect(def.status).toBe(200);
  const list = (await api("GET", "/api/perf/templates", { cookie: s.cm })).body as { name: string; itemCount: number; weightSum: number }[];
  const eng = list.find((t) => t.name === "機構設計工程師")!;
  expect([eng.itemCount, Math.round(eng.weightSum * 1000) / 1000]).toEqual([31, 1]);
  expect(list.find((t) => t.name === "研發主管(課組長)")!.itemCount).toBe(19);
  expect(list.find((t) => t.name === "研發經理(部門主管)")!.itemCount).toBe(20);
  expect((await api("POST", "/api/perf/templates/defaults", { cookie: s.cm })).body.created).toEqual([]);
});

test("評核項目匯出入：匯出 CSV、預覽、依「構面＋項目」更新／新增、取代全部、錯誤列略過", async () => {
  const s = await setup();
  const tid = (await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `匯入${s.r}` } })).body.id as string;
  const imp = (csv: string, dryRun: boolean, replace = false) => api("POST", `/api/perf/templates/${tid}/import`, { cookie: s.cm, body: { csv, dryRun, replace } });
  const head = "評核構面,評核項目,佔比(%),評核標準說明,資料來源,評核人,5分標準（優）,3分標準（符合）,1分標準（差）";
  const csv1 = `${head}\n構面一,項目甲,60,說明甲,PLM,系統,優,中,差\n構面一,項目乙,40%,說明乙,,主管,,,\n`;
  let r = await imp(csv1, true);
  expect(r.body).toMatchObject({ added: 2, updated: 0, deleted: 0, dryRun: true });
  expect(Math.round(r.body.weightSum * 1000) / 1000).toBe(1);
  expect((await api("GET", `/api/perf/templates/${tid}`, { cookie: s.cm })).body.items).toHaveLength(0); // 預覽不寫入
  expect((await imp(csv1, false)).status).toBe(200);
  // 匯出再看看
  const ex = await fetch(`${APP}/api/perf/templates/${tid}/export`, { headers: { cookie: s.cm } });
  const txt = await ex.text();
  expect(txt).toContain("評核構面,評核項目,佔比(%)");
  expect(txt).toContain("構面一,項目甲,60,說明甲,PLM,系統,優,中,差");
  // 再匯入：項目甲改 70%、新增項目丙、一列壞資料、一列公式開頭
  const csv2 = `${head}\n構面一,項目甲,70,新說明,,,,,\n構面二,項目丙,30,,,,,,\n構面二,壞佔比,abc,,,,,,\n,沒構面,5,,,,,,\n構面一,項目乙,=1+1,,,,,,\n`;
  r = await imp(csv2, true);
  expect(r.body).toMatchObject({ added: 1, updated: 1, deleted: 0 });
  expect(r.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5, 6]);
  await imp(csv2, false);
  const items = (await api("GET", `/api/perf/templates/${tid}`, { cookie: s.cm })).body.items as { name: string; weight: number; criteria: string; source: string }[];
  expect(items.map((i) => i.name)).toEqual(["項目甲", "項目乙", "項目丙"]);
  expect(items[0]).toMatchObject({ weight: 0.7, criteria: "新說明", source: "" }); // 檔案有這一欄：空白＝清空
  // 檔案沒有的欄位不動原值：只給「構面、項目、佔比」三欄
  await imp("評核構面,評核項目,佔比(%)\n構面一,項目甲,10\n", false);
  expect((await api("GET", `/api/perf/templates/${tid}`, { cookie: s.cm })).body.items[0]).toMatchObject({ weight: 0.1, criteria: "新說明" });
  // 取代全部：只留檔案裡的
  r = await imp(`${head}\n構面二,項目丙,100,,,,,,\n`, false, true);
  expect(r.body).toMatchObject({ added: 0, updated: 1, deleted: 2 });
  expect((await api("GET", `/api/perf/templates/${tid}`, { cookie: s.cm })).body.items.map((i: { name: string }) => i.name)).toEqual(["項目丙"]);
  expect((await imp("a,b\n1,2", true)).status).toBe(400); // 欄位不對
});

test("評核流程：評分計算總分與等第、評核人只能評被指派的、定稿後員工才看得到、定稿後不能改", async () => {
  const s = await setup();
  const tid = (await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `流程${s.r}` } })).body.id as string;
  await api("PATCH", `/api/perf/templates/${tid}`, { cookie: s.cm, body: { grades: [{ min: 0, label: "U 待改善" }, { min: 70, label: "N 需加強" }, { min: 80, label: "A 符合期望" }, { min: 90, label: "G 優良" }] } });
  const i1 = (await api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body: { dimension: "D1", name: "甲", weight: 0.6 } })).body.id as string;
  const i2 = (await api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body: { dimension: "D2", name: "乙", weight: 0.4 } })).body.id as string;
  const rv = await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: s.emp.id, raterId: s.rater.id, level: "P3", period: "2026" } });
  expect(rv.status).toBe(201);
  const id = rv.body.id as string;
  expect((await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: s.emp.id, period: "2026" } })).status).toBe(409); // 同人同期間同範本
  const detail = async (c: string) => api("GET", `/api/perf/reviews/${id}`, { cookie: c });
  const put = (c: string, itemId: string, score: number | null) => api("PUT", `/api/perf/reviews/${id}/scores`, { cookie: c, body: { itemId, score } });

  // 看得到誰：被指派的評核人、管理者；員工（未定稿）、其他評核人看不到
  expect((await detail(s.cr)).status).toBe(200);
  expect((await detail(s.cm)).status).toBe(200);
  expect((await detail(s.ce)).status).toBe(404);
  expect((await detail(s.cr2)).status).toBe(404);
  expect((await api("GET", "/api/perf/reviews", { cookie: s.ce })).body).toEqual([]);
  // 評分：員工與其他評核人不行；分數要 1–5 整數
  expect((await put(s.ce, i1, 5)).status).toBe(404);
  expect((await put(s.cr2, i1, 5)).status).toBe(404);
  expect((await put(s.cr, i1, 6)).status).toBe(400);
  expect((await put(s.cr, i1, 2.5)).status).toBe(400);
  expect((await put(s.cr, "不存在", 3)).status).toBe(400);
  // 只評一項：沒有總分
  let d = (await put(s.cr, i1, 5)).body;
  expect(d.computed).toMatchObject({ total: null, scoredCount: 1, itemCount: 2 });
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cm, body: { status: "final" } })).status).toBe(400); // 沒評完不能定稿
  // 評完：60×5/5 + 40×3/5 = 60 + 24 = 84 → A 符合期望（≥80）
  d = (await put(s.cr, i2, 3)).body;
  expect(d.computed.total).toBe(84);
  expect(d.computed.grade).toBe("A 符合期望");
  expect(d.computed.dims.find((x: { name: string }) => x.name === "D2")).toMatchObject({ weight: 0.4 });
  expect(Math.round(d.computed.dims.find((x: { name: string }) => x.name === "D2").rate * 1000) / 1000).toBe(0.6); // 3/5
  // 改分數、清掉
  expect((await put(s.cr, i2, 5)).body.computed.total).toBe(100);
  expect((await put(s.cr, i2, null)).body.computed.total).toBeNull();
  await put(s.cm, i2, 3);
  // 評核人能寫評語，但不能改職級／指派／定稿
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cr, body: { comment: "表現穩定" } })).status).toBe(200);
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cr, body: { level: "P9" } })).status).toBe(403);
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cr, body: { status: "final" } })).status).toBe(403);
  // 定稿
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cm, body: { status: "final" } })).status).toBe(200);
  expect((await put(s.cr, i1, 1)).status).toBe(403); // 定稿後不能改
  expect((await api("PATCH", `/api/perf/reviews/${id}`, { cookie: s.cr, body: { comment: "改評語" } })).status).toBe(403);
  // 員工現在看得到自己的結果，但不能改
  const mine = await detail(s.ce);
  expect(mine.status).toBe(200);
  expect(mine.body).toMatchObject({ canScore: false, canManage: false, comment: "表現穩定" });
  expect(mine.body.computed).toMatchObject({ total: 84, grade: "A 符合期望" });
  expect((await put(s.ce, i1, 5)).status).toBe(403);
  expect(((await api("GET", "/api/perf/reviews", { cookie: s.ce })).body as { total: number }[]).map((x) => x.total)).toEqual([84]);
  // 員工看別人的：看不到（建立另一份給評核人）
  const other = await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: s.rater2.id, period: "2026" } });
  expect((await api("GET", `/api/perf/reviews/${other.body.id}`, { cookie: s.ce })).status).toBe(404);
  // 匯出 CSV：員工可匯出自己的；總表只有管理者
  const csv = await (await fetch(`${APP}/api/perf/reviews/${id}/export`, { headers: { cookie: s.ce } })).text();
  expect(csv).toContain("綜合得分（滿分100）,84");
  expect(csv).toContain("D1,甲,60,5,60");
  expect((await fetch(`${APP}/api/perf/reviews/export`, { headers: { cookie: s.ce } })).status).toBe(403);
  const all = await (await fetch(`${APP}/api/perf/reviews/export`, { headers: { cookie: s.cm } })).text();
  expect(all).toContain("範本,評核期間,名次,姓名,職級,評核主管");
  // 範本被評核用到：不能刪；刪掉評核後可以
  expect((await api("DELETE", `/api/perf/templates/${tid}`, { cookie: s.cm })).status).toBe(409);
  expect((await api("DELETE", `/api/perf/reviews/${id}`, { cookie: s.cr })).status).toBe(403);
  await api("DELETE", `/api/perf/reviews/${id}`, { cookie: s.cm });
  await api("DELETE", `/api/perf/reviews/${other.body.id}`, { cookie: s.cm });
  expect((await api("DELETE", `/api/perf/templates/${tid}`, { cookie: s.cm })).status).toBe(200);
});

test("瀏覽器：沒權限看不到入口；管理者載入範本、調整項目、建立評核並評分；管理者頁面可設定成員權限", async ({ page, context }) => {
  const s = await setup();
  const as = async (cookie: string) => {
    await context.clearCookies();
    await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  };
  await page.setViewportSize({ width: 1400, height: 900 });

  // 沒權限：側欄沒有「績效管理」，直接進網址 404
  await as(s.cn);
  await page.goto("/tools");
  await expect(page.getByRole("link", { name: "績效管理" })).toHaveCount(0);
  expect((await page.goto("/perf"))!.status()).toBe(404);

  // 全站管理者：在權限頁替「無權」設成績效管理者
  await as(s.admin);
  await page.goto("/perf/access");
  await page.getByLabel(`無權${s.r} 的績效管理權限`).selectOption("self");
  await expect(page.getByLabel(`無權${s.r} 的績效管理權限`)).toHaveValue("self");
  await expect.poll(async () => (await api("GET", "/api/perf/access", { cookie: s.admin })).body.find((u: { id: string }) => u.id === s.nobody.id).role).toBe("self");

  // 績效管理者：側欄在「工具」之後有「績效管理」
  await as(s.cm);
  await page.goto("/tools");
  const nav = page.locator("header");
  const links = await nav.getByRole("link").allInnerTexts();
  expect(links.findIndex((t) => t.includes("績效管理"))).toBe(links.findIndex((t) => t.trim() === "工具") + 1);
  await nav.getByRole("link", { name: "績效管理" }).click();
  await expect(page).toHaveURL(/\/perf$/);
  await page.getByRole("link", { name: "評核項目" }).click();
  // 範本：載入預設（其他測試可能已載入，兩種情況都處理）
  const sel = page.getByLabel("選擇範本");
  if (!(await sel.count())) await page.getByRole("button", { name: "載入預設範本" }).click();
  await expect(sel).toBeVisible();
  await sel.selectOption({ label: "機構設計工程師（31 項）" });
  const table = page.getByRole("table", { name: "評核項目" });
  await expect(table.locator("tbody tr")).toHaveCount(31);
  await expect(page.getByTestId("tpl-weight")).toContainText("佔比合計 100% ✔");
  // 調整佔比 → 合計不是 100% 的警告 → 改回
  const w = table.getByLabel("佔比 接案數");
  await expect(w).toHaveValue("5");
  await w.fill("6");
  await w.blur();
  await expect(page.getByTestId("tpl-weight")).toContainText("101%");
  await expect(page.getByTestId("tpl-weight")).toContainText("不等於 100%");
  await w.fill("5");
  await w.blur();
  await expect(page.getByTestId("tpl-weight")).toContainText("佔比合計 100% ✔");
  // 新增一個項目再刪掉
  await page.getByLabel("新項目構面").fill("測試構面");
  await page.getByLabel("新項目名稱").fill(`新項目${s.r}`);
  await page.getByLabel("新項目佔比").fill("0");
  await page.getByRole("button", { name: "新增項目" }).click();
  await expect(table.locator("tbody tr")).toHaveCount(32);
  await page.getByRole("button", { name: `刪除項目 新項目${s.r}` }).click();
  await expect(table.locator("tbody tr")).toHaveCount(31);

  // 匯入 CSV（改一個佔比、預覽、確認）
  const csv = "評核構面,評核項目,佔比(%),評核標準說明\n專案執行與時效,接案數,5,瀏覽器匯入的說明\n";
  await page.getByLabel("評核項目 CSV 檔案").setInputFiles({ name: "items.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const box = page.getByTestId("perf-import");
  await expect(box).toContainText("更新 1 個");
  await box.getByRole("button", { name: "確認匯入" }).click();
  await expect(table.getByLabel("評核標準說明 接案數")).toHaveValue("瀏覽器匯入的說明");

  // 建立評核 → 評分 → 看到總分與等第
  await page.goto("/perf");
  await page.getByLabel("範本", { exact: true }).selectOption({ label: "機構設計工程師" });
  await page.getByLabel("被評核人").selectOption({ label: `員工${s.r}` });
  await page.getByLabel("評核主管").selectOption({ label: `評核${s.r}` });
  await page.getByLabel("職級").fill("P3");
  await page.getByLabel("評核期間").fill(`瀏覽器${s.r}`);
  await page.getByRole("button", { name: "建立並開始評分" }).click();
  await expect(page).toHaveURL(/\/perf\/review\//);
  const rv = page.getByTestId("perf-review");
  await expect(rv.getByTestId("total")).toHaveText("—");
  await expect(rv.getByTestId("weight-sum")).toHaveText("100%");
  const scoreSels = rv.getByRole("combobox", { name: /^評分 / });
  expect(await scoreSels.count()).toBe(31);
  for (let i = 0; i < 31; i++) await scoreSels.nth(i).selectOption("5");
  await expect(rv.getByTestId("total")).toHaveText("100");
  await expect(rv.getByTestId("grade")).toHaveText("E 傑出");
  await scoreSels.first().selectOption("1"); // 第一項 5% 由 5 分變 1 分 → 扣 4%
  await expect(rv.getByTestId("total")).toHaveText("96");
  await expect(rv.getByTestId("grade")).toHaveText("E 傑出");
  await rv.getByRole("button", { name: /定稿/ }).click();
  await expect(rv.getByTestId("review-status")).toContainText("定稿");
  await expect(scoreSels).toHaveCount(0); // 定稿後不能改

  // 員工（僅看自己）：清單看得到自己的結果
  await as(s.ce);
  await page.goto("/perf");
  const row = page.getByRole("table", { name: "評核" }).locator(`tr[data-review="員工${s.r}"]`).filter({ hasText: `瀏覽器${s.r}` });
  await expect(row.locator('[data-col="total"]')).toHaveText("96");
  await expect(row.locator('[data-col="grade"]')).toHaveText("E 傑出");
  await expect(page.getByRole("link", { name: "評核項目" })).toHaveCount(0);
  expect((await page.goto("/perf/templates"))!.status()).toBe(404);
});

test("排名：同範本、同期間依綜合得分排序（同分同名次）；輸出也依順序；名次只給績效管理者看", async () => {
  const s = await setup();
  const [a, b, c, d] = await Promise.all(["甲", "乙", "丙", "丁"].map((n) => createUser({ name: `${n}${s.r}` })));
  const tid = (await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `排名${s.r}` } })).body.id as string;
  const i1 = (await api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body: { dimension: "D", name: "唯一", weight: 1 } })).body.id as string;
  const mk = async (u: { id: string }, period: string, score: number | null, draft = false) => {
    const r = await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: u.id, raterId: s.rater.id, period } });
    if (score != null) await api("PUT", `/api/perf/reviews/${r.body.id}/scores`, { cookie: s.cm, body: { itemId: i1, score } });
    if (score != null && !draft) await api("PATCH", `/api/perf/reviews/${r.body.id}`, { cookie: s.cm, body: { status: "final" } });
    return r.body.id as string;
  };
  // 2026：甲 4 分(80)、乙 5 分(100)、丙 4 分(80，和甲同分)、丁還沒評；2025：甲 3 分(60)；名次只算已定稿的
  await mk(a, "2026", 4); await mk(b, "2026", 5); await mk(c, "2026", 4); await mk(d, "2026", null); await mk(a, "2025", 3);

  const list = async (cookie: string) => ((await api("GET", "/api/perf/reviews", { cookie })).body as { employeeName: string; period: string; total: number | null; rank: number | null; templateName: string }[]).filter((x) => x.templateName === `排名${s.r}`);
  const mgr = await list(s.cm);
  // 同範本內：期間新的在前，同期間依得分高到低；沒總分的在最後
  expect(mgr.map((x) => `${x.period}:${x.employeeName.replace(s.r, "")}`).filter((_, n) => n === 0 || n === 3 || n === 4)).toEqual(["2026:乙", "2026:丁", "2025:甲"]);
  expect(mgr.slice(1, 3).map((x) => x.employeeName.replace(s.r, "")).sort()).toEqual(["丙", "甲"]);
  expect(mgr.map((x) => x.rank)).toEqual([1, 2, 2, null, 1]); // 同分同名次；不同期間分開排
  expect(mgr.map((x) => x.total)).toEqual([100, 80, 80, null, 60]);
  // 評核人看得到排序，但沒有名次
  const rater = await list(s.cr);
  expect(rater.map((x) => x.total)).toEqual([100, 80, 80, null, 60]);
  expect(rater.every((x) => x.rank === null)).toBe(true);

  // 匯出總表依同樣順序，附名次
  const csv = await (await fetch(`${APP}/api/perf/reviews/export`, { headers: { cookie: s.cm } })).text();
  const lines = csv.split("\r\n").filter((l) => l.includes(`排名${s.r}`));
  expect(lines.map((l) => l.split(",")[2])).toEqual(["1", "2", "2", "", "1"]);
  expect(lines.map((l) => l.split(",")[8])).toEqual(["100", "80", "80", "", "60"]);
  expect(lines[0]).toContain(`乙${s.r}`);
});

test("排名：草稿（評核中）不參與名次，也不影響已定稿者的名次", async () => {
  const s = await setup();
  const [a, b, c] = await Promise.all(["甲", "乙", "丙"].map((n) => createUser({ name: `${n}${s.r}` })));
  const tid = (await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `草稿排名${s.r}` } })).body.id as string;
  const i1 = (await api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body: { dimension: "D", name: "唯一", weight: 1 } })).body.id as string;
  const mk = async (u: { id: string }, score: number, final: boolean) => {
    const r = await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: u.id, raterId: s.rater.id, period: "2026" } });
    await api("PUT", `/api/perf/reviews/${r.body.id}/scores`, { cookie: s.cm, body: { itemId: i1, score } });
    if (final) await api("PATCH", `/api/perf/reviews/${r.body.id}`, { cookie: s.cm, body: { status: "final" } });
  };
  await mk(a, 3, true); await mk(b, 5, false); await mk(c, 4, true); // 乙分數最高但還是草稿
  const rows = ((await api("GET", "/api/perf/reviews", { cookie: s.cm })).body as { employeeName: string; rank: number | null; status: string; templateName: string }[]).filter((x) => x.templateName === `草稿排名${s.r}`);
  const byName = Object.fromEntries(rows.map((x) => [x.employeeName.replace(s.r, ""), x.rank]));
  expect(byName).toEqual({ 甲: 2, 乙: null, 丙: 1 });
});

test("歷年趨勢：選成員看各期間已定稿的得分，草稿不列入", async ({ page, context }) => {
  const s = await setup();
  const tid = (await api("POST", "/api/perf/templates", { cookie: s.cm, body: { name: `趨勢${s.r}` } })).body.id as string;
  const i1 = (await api("POST", `/api/perf/templates/${tid}/items`, { cookie: s.cm, body: { dimension: "D", name: "唯一", weight: 1 } })).body.id as string;
  const mk = async (period: string, score: number, final: boolean) => {
    const r = await api("POST", "/api/perf/reviews", { cookie: s.cm, body: { templateId: tid, employeeId: s.emp.id, raterId: s.rater.id, period } });
    await api("PUT", `/api/perf/reviews/${r.body.id}/scores`, { cookie: s.cm, body: { itemId: i1, score } });
    if (final) await api("PATCH", `/api/perf/reviews/${r.body.id}`, { cookie: s.cm, body: { status: "final" } });
  };
  await mk("2024", 3, true); await mk("2025", 4, true); await mk("2026", 5, false);
  await context.addCookies([{ name: "session", value: s.ce.split("=")[1], url: APP }]);
  await page.goto("/perf");
  const t = page.getByTestId("perf-trend");
  await expect(t.locator('[data-col="trend-row"]')).toHaveCount(2);
  await expect(t.locator('[data-col="trend-row"]').nth(0)).toContainText("2024");
  await expect(t.locator('[data-col="trend-row"]').nth(0)).toContainText("60");
  await expect(t.locator('[data-col="trend-row"]').nth(1)).toContainText("80");
});
