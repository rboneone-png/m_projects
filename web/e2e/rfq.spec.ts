import { expect, test } from "@playwright/test";
import { APP, adminCookie, api, createUser, db, loginCookie } from "./helpers";

/** RFQ清單預設收合：展開它（已展開就不動） */
const openList = async (page: import("@playwright/test").Page) => {
  const box = page.getByTestId("rfq-list");
  if ((await box.getAttribute("open")) === null) await box.getByText("RFQ清單").click();
  await box.getByRole("table", { name: "RFQ 列表" }).waitFor();
};
const rnd = () => Math.random().toString(36).slice(2, 7);

test("API：建立 RFQ、報價、評分排名、決標、匯出；權限隔離", async () => {
  const r = rnd();
  const [a, b] = await Promise.all([createUser({ name: `甲${r}` }), createUser({ name: `乙${r}` })]);
  const [ca, cb, cadmin] = await Promise.all([loginCookie(a.email), loginCookie(b.email), adminCookie()]);

  const created = await api("POST", "/api/rfq", { cookie: ca, body: { title: `外殼${r}` } });
  expect(created.status).toBe(201);
  const id = created.body.id as string;
  const detail = async (c = ca) => (await api("GET", `/api/rfq/${id}`, { cookie: c })).body;

  let d = await detail();
  expect(d.criteria.map((c: { name: string }) => c.name)).toEqual(["價格", "交期", "品質", "服務"]);
  const quality = d.criteria.find((c: { name: string }) => c.name === "品質").id as string;

  // 兩家：A 價格低但交期長，B 價格高交期短
  const qa = (await api("POST", `/api/rfq/${id}/quotes`, { cookie: ca, body: { vendor: "A廠", price: 100, leadDays: 20 } })).body.id as string;
  const qb = (await api("POST", `/api/rfq/${id}/quotes`, { cookie: ca, body: { vendor: "B廠", price: 200, leadDays: 10 } })).body.id as string;
  await api("PATCH", `/api/rfq/${id}/quotes/${qa}`, { cookie: ca, body: { scores: { [quality]: 6 } } });
  await api("PATCH", `/api/rfq/${id}/quotes/${qb}`, { cookie: ca, body: { scores: { [quality]: 9 } } });
  d = await detail();
  const ra = d.results.find((x: { id: string }) => x.id === qa), rb = d.results.find((x: { id: string }) => x.id === qb);
  // A：價格10、交期5、品質6、服務0 → (40*10+20*5+30*6+0)/100*10 = 68；B：價格5、交期10、品質9 → (200+200+270)/100*10 = 67
  expect(ra.total).toBe(68);
  expect(rb.total).toBe(67);
  expect([ra.rank, rb.rank]).toEqual([1, 2]);

  // 調權重：價格降到 10 → B 反超
  const price = d.criteria.find((c: { type: string }) => c.type === "price").id as string;
  expect((await api("PATCH", `/api/rfq/${id}/criteria/${price}`, { cookie: ca, body: { weight: 10 } })).status).toBe(200);
  d = await detail();
  expect(d.results.find((x: { id: string }) => x.id === qb).rank).toBe(1);

  // 驗證
  expect((await api("POST", `/api/rfq/${id}/quotes`, { cookie: ca, body: { vendor: "", price: 1 } })).status).toBe(400);
  expect((await api("POST", `/api/rfq/${id}/quotes`, { cookie: ca, body: { vendor: "負價", price: -5 } })).status).toBe(400);
  expect((await api("PATCH", `/api/rfq/${id}/quotes/${qa}`, { cookie: ca, body: { scores: { [quality]: 11 } } })).status).toBe(400);
  expect((await api("POST", `/api/rfq/${id}/criteria`, { cookie: ca, body: { name: "又一個價格", weight: 5, type: "price" } })).status).toBe(400);
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: ca, body: { status: "awarded" } })).status).toBe(400); // 決標要選得標者
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: ca, body: { status: "awarded", awardedQuoteId: qb } })).status).toBe(200);
  expect((await detail()).awardedQuoteId).toBe(qb);
  const list = (await api("GET", "/api/rfq", { cookie: ca })).body as { id: string; awardedVendor: string | null; best: { vendor: string } }[];
  expect(list.find((x) => x.id === id)).toMatchObject({ awardedVendor: "B廠", best: { vendor: "B廠" } });

  // 匯出
  const csv = await (await fetch(`${APP}/api/rfq/${id}/export`, { headers: { cookie: ca } })).text();
  expect(csv).toContain("A廠");
  expect(csv.split("\n")[0]).toContain("總分");

  // 權限：別人看不到、不能動；管理者看得到；只有建立者／管理者能刪
  expect((await api("GET", `/api/rfq/${id}`, { cookie: cb })).status).toBe(404);
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: cb, body: { title: "x" } })).status).toBe(404);
  expect(((await api("GET", "/api/rfq", { cookie: cb })).body as unknown[]).length).toBe(0);
  expect((await api("GET", `/api/rfq/${id}`, { cookie: cadmin })).status).toBe(200);
  expect((await api("GET", `/api/rfq/${id}`, {})).status).toBe(401);

  // 掛在別人的專案不行；掛在自己的專案 → 專案成員看得到
  const p = await db.project.create({ data: { name: `專案${r}`, members: { create: [{ userId: a.id, role: "owner" }] } } });
  expect((await api("POST", "/api/rfq", { cookie: cb, body: { title: "偷掛", projectId: p.id } })).status).toBe(404);
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: ca, body: { projectId: p.id } })).status).toBe(200);
  await db.projectMember.create({ data: { projectId: p.id, userId: b.id, role: "viewer" } });
  expect((await api("GET", `/api/rfq/${id}`, { cookie: cb })).status).toBe(200);
  expect((await api("DELETE", `/api/rfq/${id}`, { cookie: cb })).status).toBe(403);
  // 專案的檢視者只能看：不能改 RFQ、報價、評分項目；升成編輯者就可以
  expect((await detail(cb)).canEdit).toBe(false);
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: cb, body: { title: "亂改" } })).status).toBe(403);
  expect((await api("POST", `/api/rfq/${id}/quotes`, { cookie: cb, body: { vendor: "C廠" } })).status).toBe(403);
  expect((await api("PATCH", `/api/rfq/${id}/quotes/${qa}`, { cookie: cb, body: { note: "x" } })).status).toBe(403);
  expect((await api("POST", `/api/rfq/${id}/criteria`, { cookie: cb, body: { name: "新項", weight: 1 } })).status).toBe(403);
  await db.projectMember.update({ where: { projectId_userId: { projectId: p.id, userId: b.id } }, data: { role: "editor" } });
  expect((await detail(cb)).canEdit).toBe(true);
  expect((await api("PATCH", `/api/rfq/${id}`, { cookie: cb, body: { title: `外殼${r}` } })).status).toBe(200);

  // 刪掉得標的報價 → 回到詢價中；刪 RFQ 連同報價
  await api("DELETE", `/api/rfq/${id}/quotes/${qb}`, { cookie: ca });
  expect(await detail()).toMatchObject({ status: "open", awardedQuoteId: null });
  expect((await api("DELETE", `/api/rfq/${id}`, { cookie: ca })).status).toBe(200);
  expect(await db.rfqQuote.count({ where: { rfqId: id } })).toBe(0);
});

test("機構專案的 RFQ 掛在機構專案；兩個入口看同一份資料", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `機構${r}` });
  const cookie = await loginCookie(u.email);
  const mech = await db.mechProject.create({ data: { code: `T${r}`, name: `機構案${r}`, pm: u.name } });
  const created = await api("POST", "/api/rfq", { cookie, body: { title: `機構詢價${r}`, mechProjectId: mech.id } });
  expect(created.status).toBe(201);
  await api("POST", "/api/rfq", { cookie, body: { title: `一般詢價${r}` } });
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);

  await page.goto("/mech/rfq"); // 機構專案入口：預設只看機構專案的
  await expect(page.getByRole("table", { name: "RFQ 列表" })).toBeHidden(); // 清單預設收合
  await openList(page);
  const table = page.getByRole("table", { name: "RFQ 列表" });
  await expect(table.getByRole("row", { name: new RegExp(`機構詢價${r}`) })).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(`一般詢價${r}`) })).toHaveCount(0);

  await page.goto("/rfq"); // 我的專案入口：全部
  await openList(page);
  await expect(table.getByRole("row", { name: new RegExp(`機構詢價${r}`) })).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(`一般詢價${r}`) })).toBeVisible();
  await page.getByLabel("RFQ 範圍").selectOption("project");
  await expect(table.getByRole("row", { name: new RegExp(`機構詢價${r}`) })).toHaveCount(0);
});

test("瀏覽器：新增 RFQ、加供應商、填分數、排名、決標、刪除（需再按一次確認）", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `操作${r}` });
  await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/rfq");

  await page.getByLabel("新 RFQ 專案").fill(`螺絲${r}`);
  await page.getByRole("button", { name: "＋ 新增 RFQ" }).click();
  const detail = page.getByRole("region", { name: "RFQ 內容" });
  await expect(detail.getByLabel("RFQ 專案名稱")).toHaveValue(`螺絲${r}`);

  for (const [v, price, lead] of [["慢又便宜", "100", "30"], ["快但貴", "300", "5"]]) {
    await detail.getByLabel("新供應商名稱").fill(v);
    await detail.getByLabel("新供應商報價").fill(price);
    await detail.getByLabel("新供應商交期").fill(lead);
    await detail.getByRole("button", { name: "＋ 新增供應商" }).click();
    await expect(detail.getByRole("row", { name: new RegExp(v) })).toBeVisible();
  }
  const rowOf = (v: string) => detail.locator(`tr[data-vendor="${v}"]`);
  // 價格 40%＋交期 20%：慢又便宜的價格與總分較高，先排第一
  await expect(rowOf("慢又便宜").locator('[data-col="rank"]')).toContainText("1");
  await detail.getByLabel("快但貴 品質").fill("10");
  await detail.getByLabel("快但貴 品質").blur();
  await expect(rowOf("快但貴").locator('[data-col="total"]')).not.toHaveText("0");

  // 調高品質權重到 500 → 快但貴 反超
  await detail.getByLabel("品質 權重").fill("500");
  await detail.getByLabel("品質 權重").blur();
  await expect(rowOf("快但貴").locator('[data-col="rank"]')).toContainText("1");

  // 決標
  await detail.getByLabel("RFQ 狀態").selectOption("awarded");
  await expect(detail.getByLabel("得標供應商")).toBeVisible();
  await detail.getByLabel("得標供應商").selectOption({ label: "快但貴" });
  await expect(rowOf("快但貴").locator('[data-col="rank"]')).toContainText("🏆");

  // 刪除需再按一次
  await detail.getByRole("button", { name: "刪除", exact: true }).click();
  await expect(detail.getByRole("button", { name: "再按一次確認刪除" })).toBeVisible();
  await detail.getByRole("button", { name: "再按一次確認刪除" }).click();
  await expect(page.getByRole("region", { name: "RFQ 內容" })).toHaveCount(0);
  await openList(page);
  await expect(page.getByRole("table", { name: "RFQ 列表" })).not.toContainText(`螺絲${r}`);
});

test("RFQ 表頭欄位：編號自動編／不可重複、產業客戶…、報價與成本算毛利率、清單匯出", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `表頭${r}` });
  const cookie = await loginCookie(u.email);
  const full = { title: `充電槍${r}`, industry: "車用", customer: `客戶${r}`, dept: "RD", evaluator: "小明", sales: "阿華", startDate: "2026-03-01", target: "SOP 2027Q1", annualVolume: 120000, quotePrice: 8, cost: 6 };
  const c1 = await api("POST", "/api/rfq", { cookie, body: full });
  expect(c1.status).toBe(201);
  const d1 = (await api("GET", `/api/rfq/${c1.body.id}`, { cookie })).body;
  expect(d1.code).toMatch(/^RFQ-\d{4}-\d{3,}$/); // 自動編號
  expect(d1).toMatchObject({ industry: "車用", customer: `客戶${r}`, dept: "RD", evaluator: "小明", sales: "阿華", startDate: "2026-03-01", target: "SOP 2027Q1", annualVolume: 120000, quotePrice: 8, cost: 6, margin: 25 });

  // 自訂編號；重複 → 409；改編號重複 → 409
  const mine = `X-${r}`;
  expect((await api("POST", "/api/rfq", { cookie, body: { title: "自訂", code: mine } })).status).toBe(201);
  expect((await api("POST", "/api/rfq", { cookie, body: { title: "重複", code: mine } })).status).toBe(409);
  expect((await api("PATCH", `/api/rfq/${c1.body.id}`, { cookie, body: { code: mine } })).status).toBe(409);
  expect((await api("PATCH", `/api/rfq/${c1.body.id}`, { cookie, body: { code: "" } })).status).toBe(400);
  // 驗證
  expect((await api("POST", "/api/rfq", { cookie, body: { title: "負價", quotePrice: -1 } })).status).toBe(400);
  expect((await api("POST", "/api/rfq", { cookie, body: { title: "壞日期", startDate: "3/1" } })).status).toBe(400);
  // 沒填成本 → 沒有毛利率
  const c3 = await api("POST", "/api/rfq", { cookie, body: { title: "無成本", quotePrice: 5 } });
  expect((await api("GET", `/api/rfq/${c3.body.id}`, { cookie })).body.margin).toBeNull();

  // 清單匯出：欄位順序同表頭
  const csv = await (await fetch(`${APP}/api/rfq/export`, { headers: { cookie } })).text();
  expect(csv.split("\n")[0]).toContain("RFQ編號,產業,客戶,專案,部門,評估人員,業務,開始日,目標,年用量,報價(USD),成本(USD),毛利率(%)");
  expect(csv).toContain(`充電槍${r}`);

  // 瀏覽器：列表欄位、毛利率、編輯欄位
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  await openList(page);
  const table = page.getByRole("table", { name: "RFQ 列表" });
  await expect(table.getByRole("columnheader")).toHaveText(["圖片", "RFQ編號", "產業", "客戶", "專案", "部門", "評估人員", "業務", "開始日", "目標", "年用量", "報價(USD)", "成本(USD)", "毛利率", "狀態", "供應商報價", "得標"]);
  const row = table.getByRole("row").filter({ hasText: `充電槍${r}` });
  await expect(row.locator('[data-col="margin"]')).toHaveText("25%");
  await row.getByRole("button", { name: `充電槍${r}` }).click();
  const detail = page.getByRole("region", { name: "RFQ 內容" });
  await detail.getByLabel("RFQ 成本（USD）").fill("4");
  await detail.getByLabel("RFQ 成本（USD）").blur();
  await expect(detail.getByLabel("RFQ 毛利率")).toHaveText("50%");
  await expect(row.locator('[data-col="margin"]')).toHaveText("50%");
});

test("RFQ 匯入 CSV：預覽、新增、依編號更新（空白不動原值）、錯誤列略過、不能動別人的", async ({ page, context }) => {
  const r = rnd();
  const [u, other] = await Promise.all([createUser({ name: `匯入${r}` }), createUser({ name: `別人${r}` })]);
  const cookie = await loginCookie(u.email);
  const existing = await api("POST", "/api/rfq", { cookie, body: { title: `舊案${r}`, code: `IMP-${r}-1`, customer: "舊客戶", quotePrice: 10, cost: 7 } });
  const foreign = await api("POST", "/api/rfq", { cookie: await loginCookie(other.email), body: { title: "別人的", code: `IMP-${r}-X` } });
  expect(foreign.status).toBe(201);

  const header = "RFQ編號,產業,客戶,專案,部門,評估人員,業務,開始日,目標,年用量,報價(USD),成本(USD),毛利率(%),狀態";
  const csv = [
    header,
    `IMP-${r}-1,車用,,,RD,,,,,,12,,,`, // 更新：客戶、專案空白不動；報價改 12
    `,醫療,新客戶${r},新案${r},QA,小明,阿華,2026/3/5,SOP,"120,000",8.5,6,,`, // 新增（編號自動）
    `IMP-${r}-N,,客戶N,指定編號${r},,,,,,,,,,`, // 新增（指定編號）
    `,,客戶只有${r},,,,,,,,,,,`, // 新增卻沒有專案
    `,,,壞日期${r},,,,3/5,,,,,,`,
    `,,,負數${r},,,,,,,-1,,,`,
    `IMP-${r}-X,,,偷改,,,,,,,,,,`, // 別人的編號 → 不能撞
  ].join("\n");

  const prev = await api("POST", "/api/rfq/import", { cookie, body: { csv, dryRun: true } });
  expect(prev.status).toBe(200);
  expect(prev.body).toMatchObject({ created: 2, updated: 1, dryRun: true });
  expect(prev.body.errors.map((e: { row: number }) => e.row)).toEqual([5, 6, 7, 8]);
  expect(await db.rfq.count({ where: { title: `新案${r}` } })).toBe(0); // 預覽不寫入

  const done = await api("POST", "/api/rfq/import", { cookie, body: { csv } });
  expect(done.body).toMatchObject({ created: 2, updated: 1, dryRun: false });
  const upd = (await api("GET", `/api/rfq/${existing.body.id}`, { cookie })).body;
  expect(upd).toMatchObject({ industry: "車用", customer: "舊客戶", title: `舊案${r}`, dept: "RD", quotePrice: 12, cost: 7 });
  const created = await db.rfq.findFirstOrThrow({ where: { title: `新案${r}` }, include: { criteria: true } });
  expect(created).toMatchObject({ customer: `新客戶${r}`, startDate: "2026-03-05", annualVolume: 120000, quotePrice: 8.5, cost: 6, createdById: u.id });
  expect(created.code).toMatch(/^RFQ-\d{4}-\d{3,}$/);
  expect(created.criteria).toHaveLength(4); // 預設評分項目
  expect((await db.rfq.findFirstOrThrow({ where: { title: `指定編號${r}` } })).code).toBe(`IMP-${r}-N`);
  expect((await db.rfq.findFirstOrThrow({ where: { code: `IMP-${r}-X` } })).title).toBe("別人的");

  // 結構錯誤
  expect((await api("POST", "/api/rfq/import", { cookie, body: { csv: "甲,乙\n1,2" } })).status).toBe(400);
  expect((await api("POST", "/api/rfq/import", { cookie, body: { csv: header } })).status).toBe(400);
  expect((await api("POST", "/api/rfq/import", { body: { csv } })).status).toBe(401);

  // 瀏覽器：選檔 → 預覽 → 確認匯入 → 列表出現
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  // 「匯入 CSV」按鈕就在「匯出清單 CSV」旁；選檔後自動預覽，確認才寫入
  await expect(page.getByRole("link", { name: "匯出清單 CSV" })).toBeVisible();
  await expect(page.getByRole("button", { name: "⬆️ 匯入 CSV" })).toBeVisible();
  const box = page.getByTestId("rfq-import");
  await expect(box).toHaveCount(0);
  await page.getByLabel("RFQ CSV 檔案").setInputFiles({ name: "rfq.csv", mimeType: "text/csv", buffer: Buffer.from(`${header}\n,,,瀏覽器匯入${r},,,,,,,5,3,,\n`) });
  await expect(box.getByTestId("rfq-import-result")).toContainText("預覽：新增 1 筆、更新 0 筆");
  expect(await db.rfq.count({ where: { title: `瀏覽器匯入${r}` } })).toBe(0);
  await box.getByRole("button", { name: "確認匯入" }).click();
  await expect(box.getByTestId("rfq-import-result")).toContainText("已匯入：新增 1 筆");
  await openList(page);
  await expect(page.getByRole("table", { name: "RFQ 列表" }).getByRole("row").filter({ hasText: `瀏覽器匯入${r}` }).locator('[data-col="margin"]')).toHaveText("40%");
});

test("RFQ清單：預設收合；點欄位標題由小到大、再點由大到小；空值排最後", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `排序${r}` });
  const cookie = await loginCookie(u.email);
  for (const [t, cust, price] of [["丙", "Z客戶", 30], ["甲", "A客戶", 10], ["乙", "M客戶", null], ["丁", "B客戶", 20]] as const) {
    await api("POST", "/api/rfq", { cookie, body: { title: `${t}${r}`, customer: cust, quotePrice: price } });
  }
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  await expect(page.getByRole("table", { name: "RFQ 列表" })).toBeHidden();
  await expect(page.getByTestId("rfq-list")).toContainText("4 筆");
  await openList(page);
  const table = page.getByRole("table", { name: "RFQ 列表" });
  const order = async () => (await table.locator("tbody tr td:nth-child(5)").allInnerTexts()).map((t) => t.split("\n")[0].replace(r, ""));
  expect(await order()).toEqual(["丁", "乙", "甲", "丙"]); // 預設：最新建立在前

  await table.getByRole("button", { name: "專案", exact: true }).click(); // 專案 由小到大
  await expect(table.getByRole("columnheader", { name: /專案/ })).toHaveAttribute("aria-sort", "ascending");
  const asc = await order();
  expect([...asc].sort((a, b) => a.localeCompare(b, "zh-Hant"))).toEqual(asc);
  await table.getByRole("button", { name: /^專案/ }).click(); // 再點：由大到小
  await expect(table.getByRole("columnheader", { name: /專案/ })).toHaveAttribute("aria-sort", "descending");
  expect(await order()).toEqual([...asc].reverse());

  await table.getByRole("button", { name: "報價(USD)" }).click(); // 數字排序，空值在最後
  expect(await order()).toEqual(["甲", "丁", "丙", "乙"]);
  await table.getByRole("button", { name: /^報價\(USD\)/ }).click();
  expect(await order()).toEqual(["丙", "丁", "甲", "乙"]); // 由大到小，空值仍在最後

  await table.getByRole("button", { name: "客戶" }).click();
  expect(await order()).toEqual(["甲", "丁", "乙", "丙"]); // A B M Z
});

// 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("RFQ 圖片：貼上（新增時與展開後）、清單縮圖、刪除；API 只收圖片、權限隔離", async ({ page, context }) => {
  const r = rnd();
  const [u, other] = await Promise.all([createUser({ name: `圖${r}` }), createUser({ name: `外${r}` })]);
  const cookie = await loginCookie(u.email);
  const created = await api("POST", "/api/rfq", { cookie, body: { title: `圖片API${r}` } });
  const id = created.body.id as string;
  const up = (c: string, name: string, data: Buffer, type = "image/png") => {
    const fd = new FormData();
    fd.append("file", new Blob([new Uint8Array(data)], { type }), name);
    return fetch(`${APP}/api/rfq/${id}/images`, { method: "POST", headers: { cookie: c }, body: fd });
  };
  const ok = await up(cookie, "a.png", PNG);
  expect(ok.status).toBe(201);
  const imgId = ((await ok.json()) as { id: string }).id;
  expect((await up(cookie, "fake.png", Buffer.from("<script>alert(1)</script>"))).status).toBe(400); // 副檔名／類型是圖片但內容不是
  expect((await up(cookie, "x.pdf", Buffer.from("%PDF-1.4"), "application/pdf")).status).toBe(400);
  const get = await fetch(`${APP}/api/rfq/${id}/images/${imgId}`, { headers: { cookie } });
  expect(get.status).toBe(200);
  expect(get.headers.get("content-type")).toBe("image/png");
  expect(Buffer.from(await get.arrayBuffer()).equals(PNG)).toBe(true);
  // 別人看不到
  const oc = await loginCookie(other.email);
  expect((await fetch(`${APP}/api/rfq/${id}/images/${imgId}`, { headers: { cookie: oc } })).status).toBe(404);
  expect((await up(oc, "b.png", PNG)).status).toBe(404);
  expect((await fetch(`${APP}/api/rfq/${id}/images/${imgId}`)).status).toBe(401);
  // 上限 8 張（已有 1）
  for (let i = 0; i < 7; i++) expect((await up(cookie, `n${i}.png`, PNG)).status).toBe(201);
  expect((await up(cookie, "over.png", PNG)).status).toBe(400);
  // 刪除 RFQ 連同圖片
  expect((await api("DELETE", `/api/rfq/${id}`, { cookie })).status).toBe(200);
  expect(await db.rfqImage.count({ where: { rfqId: id } })).toBe(0);

  // 瀏覽器：新增時貼上圖片
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  await page.getByLabel("新 RFQ 專案").fill(`貼圖${r}`);
  const zone = page.getByRole("group", { name: "新 RFQ 貼上圖片" });
  await zone.focus();
  await zone.evaluate((el, b64) => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "shot.png", { type: "image/png" }));
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, PNG.toString("base64"));
  await expect(page.getByRole("list", { name: "待上傳圖片" }).getByRole("img")).toHaveCount(1);
  await page.getByRole("button", { name: "＋ 新增 RFQ" }).click();
  const detail = page.getByRole("region", { name: "RFQ 內容" });
  await expect(detail.getByRole("list", { name: "RFQ 圖片" }).getByRole("img")).toHaveCount(1);

  // 清單縮圖
  await openList(page);
  const row = page.getByRole("table", { name: "RFQ 列表" }).getByRole("row").filter({ hasText: `貼圖${r}` });
  await expect(row.locator('[data-col="thumb"] img')).toHaveCount(1);
  await expect(row.locator('[data-col="thumb"] img')).toHaveJSProperty("complete", true);
  expect(await row.locator('[data-col="thumb"] img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  // 展開後再用選檔加一張，再刪一張
  await detail.getByLabel("RFQ 貼上圖片（選檔）").setInputFiles({ name: "two.png", mimeType: "image/png", buffer: PNG });
  await expect(detail.getByRole("list", { name: "RFQ 圖片" }).getByRole("img")).toHaveCount(2);
  await expect(row.locator('[data-col="thumb"]')).toContainText("2");
  await detail.getByRole("button", { name: "刪除圖片 two.png" }).click();
  await expect(detail.getByRole("list", { name: "RFQ 圖片" }).getByRole("img")).toHaveCount(1);
});

test("評估人員與業務：可從使用者清單選、打關鍵字快選；以前輸入過的名字也列出", async ({ page, context }) => {
  const r = rnd();
  const [u, m] = await Promise.all([createUser({ name: `王小明${r}` }), createUser({ name: `李大華${r}` })]);
  await db.user.update({ where: { id: m.id }, data: { jobFunction: "業務" } });
  const cookie = await loginCookie(u.email);
  await api("POST", "/api/rfq", { cookie, body: { title: `舊單${r}`, evaluator: `外部顧問${r}`, sales: `王小明${r}` } }); // 手打過的名字
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  const values = async () => page.locator("datalist#rfq-people option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  const all = await values();
  expect(all).toContain(`王小明${r}`);
  expect(all).toContain(`李大華${r}`);
  expect(all).toContain(`外部顧問${r}`); // 以前輸入過、不在使用者清單
  expect(all.filter((v) => v === `王小明${r}`)).toHaveLength(1); // 不重複
  await expect(page.getByLabel("新 RFQ 評估人員")).toHaveAttribute("list", "rfq-people");
  await expect(page.getByLabel("新 RFQ 業務")).toHaveAttribute("list", "rfq-people");

  // 選了名字就存進去；展開後兩欄也有同樣的候選
  await page.getByLabel("新 RFQ 專案").fill(`選人${r}`);
  await page.getByLabel("新 RFQ 評估人員").fill(`王小明${r}`);
  await page.getByLabel("新 RFQ 業務").fill(`李大華${r}`);
  await page.getByRole("button", { name: "＋ 新增 RFQ" }).click();
  const detail = page.getByRole("region", { name: "RFQ 內容" });
  await expect(detail.getByLabel("RFQ 評估人員")).toHaveValue(`王小明${r}`);
  await expect(detail.getByLabel("RFQ 業務")).toHaveValue(`李大華${r}`);
  await expect(detail.getByLabel("RFQ 評估人員")).toHaveAttribute("list", "rfq-people");
  await expect(detail.getByLabel("RFQ 業務")).toHaveAttribute("list", "rfq-people");
});

test("RFQ 關鍵字搜尋：在匯入旁；多個關鍵字都要符合；搜尋時自動展開清單", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `搜尋${r}` });
  const cookie = await loginCookie(u.email);
  await api("POST", "/api/rfq", { cookie, body: { title: `充電槍${r}`, customer: `特斯拉${r}`, industry: "車用", evaluator: "小明" } });
  await api("POST", "/api/rfq", { cookie, body: { title: `連接器${r}`, customer: `蘋果${r}`, industry: "消費性", evaluator: "小明" } });
  await api("POST", "/api/rfq", { cookie, body: { title: `散熱片${r}`, customer: `特斯拉${r}`, industry: "車用", evaluator: "阿華" } });
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  const search = page.getByLabel("搜尋 RFQ");
  await expect(page.getByRole("button", { name: "⬆️ 匯入 CSV" })).toBeVisible(); // 搜尋框和匯入同一列
  await expect(search).toBeVisible();
  await expect(page.getByRole("table", { name: "RFQ 列表" })).toBeHidden(); // 預設收合

  const table = page.getByRole("table", { name: "RFQ 列表" });
  const titles = async () => (await table.locator("tbody tr td:nth-child(5)").allInnerTexts()).map((t) => t.split("\n")[0].replace(r, ""));
  await search.fill(`特斯拉${r}`); // 一個關鍵字：自動展開
  await expect(table).toBeVisible();
  expect((await titles()).sort()).toEqual(["散熱片", "充電槍"].sort());
  await expect(page.getByTestId("rfq-list")).toContainText("符合 2 / 3");

  await search.fill(`特斯拉${r} 小明`); // 兩個關鍵字（AND）
  await expect.poll(titles).toEqual(["充電槍"]);
  await search.fill(`車用 ${r.toUpperCase()}`); // 不分大小寫；產業欄也搜得到
  await expect.poll(async () => (await titles()).sort()).toEqual(["散熱片", "充電槍"].sort());
  await search.fill("根本沒有的字");
  await expect(table).toContainText("沒有符合關鍵字的 RFQ");
  await search.fill("");
  await expect.poll(async () => (await titles()).length).toBe(3);
});

test("RFQ 統計：評估人員、業務分開統計，只列合計／詢價中／已決標，附橫向長條圖；可設定年度範圍", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `統計${r}` });
  const cookie = await loginCookie(u.email);
  const [a, b] = [`甲君${r}`, `乙君${r}`];
  const mk = (body: object) => api("POST", "/api/rfq", { cookie, body });
  await mk({ title: "A1", evaluator: a, sales: b, startDate: "2025-03-01" });
  await mk({ title: "A2", evaluator: a, sales: a, startDate: "2025-08-01" });
  const a3 = await mk({ title: "A3", evaluator: b, startDate: "2026-02-01" });
  await mk({ title: "A4", sales: a, startDate: "2026-05-01" });
  await mk({ title: "A5" }); // 沒有人員 → 未歸屬
  const q = await api("POST", `/api/rfq/${a3.body.id}/quotes`, { cookie, body: { vendor: "V" } });
  await api("PATCH", `/api/rfq/${a3.body.id}`, { cookie, body: { status: "awarded", awardedQuoteId: q.body.id } });

  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/all/dashboard");
  const box = page.getByTestId("rfq-stats");
  // 統計搬到儀表板，且在「人員與專案清單」下方
  const rosterY = (await page.getByTestId("roster").boundingBox())!.y;
  expect((await box.boundingBox())!.y).toBeGreaterThan(rosterY);
  const table = box.getByRole("table", { name: "評估人員統計" });
  await expect(table).toBeHidden(); // 預設收合
  await box.locator("summary").click();
  // 預設是當年度；這個測試要看全部資料，先改成不限
  const thisYear = String(new Date().getFullYear());
  await expect(box.getByLabel("統計起年")).toHaveValue(thisYear);
  await expect(box.getByLabel("統計迄年")).toHaveValue(thisYear);
  await box.getByLabel("統計起年").selectOption("");
  await box.getByLabel("統計迄年").selectOption("");
  const cell = (t: typeof table, m: string, col: string) => t.locator(`tr[data-member="${m}"] [data-col="${col}"]`);

  // 評估人員：甲 2（A1、A2）、乙 1（A3，已決標）
  await expect(cell(table, a, "total")).toHaveText("2");
  await expect(cell(table, b, "total")).toHaveText("1");
  await expect(cell(table, b, "awarded")).toHaveText("1");
  await expect(cell(table, a, "open")).toHaveText("2");
  await expect(table.getByRole("columnheader")).toHaveText(["評估人員", "RFQ 合計", "詢價中", "已決標"]); // 已決標後面的欄位不要
  await expect(box.getByTestId("rfq-stats-summary")).toContainText("共 5 張");
  await expect(box.getByTestId("rfq-stats-summary")).toContainText("2 張沒有填評估人員");
  // 橫向長條圖：甲最長 100%，乙一半
  const bar = (m: string) => box.locator(`[data-bar="${m}"]`);
  await expect(bar(a)).toContainText("2");
  await expect(bar(b)).toContainText("1");
  expect(await bar(a).locator("div > div").evaluate((e) => (e as HTMLElement).style.width)).toBe("100%");
  expect(await bar(b).locator("div > div").evaluate((e) => (e as HTMLElement).style.width)).toBe("50%");

  // 業務：甲 2（A2、A4）、乙 1（A1）
  await box.getByLabel("統計維度").selectOption("sales");
  const t2 = box.getByRole("table", { name: "業務統計" });
  await expect(cell(t2, a, "total")).toHaveText("2");
  await expect(cell(t2, b, "total")).toHaveText("1");

  // 只看 2026（業務）：甲 A4
  await box.getByLabel("統計起年").selectOption("2026");
  await expect(cell(t2, a, "total")).toHaveText("1");
  await expect(t2.locator(`tr[data-member="${b}"]`)).toHaveCount(0);
  // 起年晚於迄年：沒有資料
  await box.getByLabel("統計迄年").selectOption("2025");
  await expect(t2).toContainText("沒有可統計的 RFQ");
  await expect(box.getByTestId("rfq-stats-chart")).toHaveCount(0);
});

test("RFQ 統計：可切換依客戶、產業統計（每張算一次，沒填的歸「（未填）」）", async ({ page, context }) => {
  const r = rnd();
  const u = await createUser({ name: `維度${r}` });
  const cookie = await loginCookie(u.email);
  const [c1, c2, i1] = [`客甲${r}`, `客乙${r}`, `產甲${r}`];
  const mk = (body: object) => api("POST", "/api/rfq", { cookie, body });
  await mk({ title: "D1", customer: c1, industry: i1, startDate: "2025-03-01", quotePrice: 100, cost: 80 });
  await mk({ title: "D2", customer: c1, industry: i1, startDate: "2025-04-01", quotePrice: 50, cost: 25 });
  await mk({ title: "D3", customer: c2, startDate: "2026-04-01", quotePrice: 10 });
  await context.addCookies([{ name: "session", value: cookie.split("=")[1], url: APP }]);
  await page.goto("/all/dashboard");
  const box = page.getByTestId("rfq-stats");
  await box.locator("summary").click();
  await box.getByLabel("統計起年").selectOption("");
  await box.getByLabel("統計迄年").selectOption("");
  await box.getByLabel("統計維度").selectOption("customer");
  const table = box.getByRole("table", { name: "客戶統計" });
  const cell = (m: string, col: string) => table.locator(`tr[data-member="${m}"] [data-col="${col}"]`);
  await expect(cell(c1, "total")).toHaveText("2");
  await expect(cell(c2, "total")).toHaveText("1");
  await expect(table.locator('[data-col="evaluator"]')).toHaveCount(0); // 沒有評估／業務欄
  await box.getByLabel("統計維度").selectOption("industry");
  const t2 = box.getByRole("table", { name: "產業統計" });
  await expect(t2.locator(`tr[data-member="${i1}"] [data-col="total"]`)).toHaveText("2");
  await expect(t2.locator('tr[data-member="（未填）"] [data-col="total"]')).toHaveText("1");
  // 年度範圍同樣適用
  await box.getByLabel("統計起年").selectOption("2026");
  await expect(t2.locator(`tr[data-member="${i1}"]`)).toHaveCount(0);
});

test("RFQ清單：點整列開啟內容；沒有編輯權限的人欄位唯讀", async ({ page, context }) => {
  const r = rnd();
  const [a, b] = await Promise.all([createUser({ name: `編${r}` }), createUser({ name: `看${r}` })]);
  const ca = await loginCookie(a.email);
  const p = await db.project.create({ data: { name: `專案${r}`, members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "viewer" }] } } });
  const id = (await api("POST", "/api/rfq", { cookie: ca, body: { title: `點開${r}`, customer: "客甲", projectId: p.id } })).body.id as string;

  for (const [u, editable] of [[a, true], [b, false]] as const) {
    await context.clearCookies();
    await context.addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
    await page.goto("/rfq");
    await openList(page);
    await page.locator(`tr[data-code]`, { hasText: `點開${r}` }).locator("td").nth(3).click(); // 點「客戶」欄，不是標題連結
    const detail = page.getByRole("region", { name: "RFQ 內容" });
    await expect(detail).toBeVisible();
    await expect(detail.getByLabel("RFQ 客戶")).toHaveValue(editable ? "客甲" : "客乙");
    if (editable) {
      await expect(detail.getByLabel("RFQ 客戶")).toBeEnabled();
      await detail.getByLabel("RFQ 客戶").fill("客乙");
      await detail.getByLabel("RFQ 客戶").blur();
      await expect.poll(async () => (await api("GET", `/api/rfq/${id}`, { cookie: ca })).body.customer).toBe("客乙");
    } else {
      await expect(detail.getByLabel("RFQ 客戶")).toBeDisabled();
      await expect(page.getByText("你只有檢視權限")).toBeVisible();
    }
  }
});

test("RFQ 檔案：任何格式都能上傳、下載（一律當附件）、刪除；檢視者不能傳", async ({ page, context }) => {
  const r = rnd();
  const [a, b] = await Promise.all([createUser({ name: `傳${r}` }), createUser({ name: `閱${r}` })]);
  const [ca, cb] = await Promise.all([loginCookie(a.email), loginCookie(b.email)]);
  const p = await db.project.create({ data: { name: `專案${r}`, members: { create: [{ userId: a.id, role: "owner" }, { userId: b.id, role: "viewer" }] } } });
  const id = (await api("POST", "/api/rfq", { cookie: ca, body: { title: `檔案${r}`, projectId: p.id } })).body.id as string;
  const up = (cookie: string, name: string, body: string | Buffer, size = 0) => {
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(size ? Buffer.alloc(size, 1) : Buffer.from(body))], name));
    return fetch(`${APP}/api/rfq/${id}/files`, { method: "POST", headers: { cookie }, body: fd });
  };

  const html = await up(ca, "報價單.html", "<script>alert(1)</script>");
  expect(html.status).toBe(201);
  const fid = (await html.json()).id as string;
  expect((await up(ca, "圖紙.dwg", "DWG")).status).toBe(201);
  expect((await up(ca, "空.txt", "")).status).toBe(400);
  expect((await up(ca, "大.bin", "", 11 * 1024 * 1024)).status).toBe(400);
  expect((await up(cb, "偷傳.txt", "x")).status).toBe(403);

  const dl = await fetch(`${APP}/api/rfq/${id}/files/${fid}`, { headers: { cookie: cb } }); // 檢視者可以下載
  expect(dl.status).toBe(200);
  expect(dl.headers.get("content-type")).toBe("application/octet-stream");
  expect(dl.headers.get("content-disposition")).toContain("attachment");
  expect(await dl.text()).toBe("<script>alert(1)</script>");
  expect((await api("GET", `/api/rfq/${id}`, { cookie: ca })).body.files.map((f: { filename: string }) => f.filename)).toEqual(["報價單.html", "圖紙.dwg"]);
  expect((await api("DELETE", `/api/rfq/${id}/files/${fid}`, { cookie: cb })).status).toBe(403);

  await context.addCookies([{ name: "session", value: ca.split("=")[1], url: APP }]);
  await page.goto("/rfq");
  await openList(page);
  await page.locator("tr[data-code]", { hasText: `檔案${r}` }).locator("td").nth(3).click();
  const detail = page.getByRole("region", { name: "RFQ 內容" });
  await detail.getByLabel("RFQ 上傳檔案").setInputFiles({ name: "規格.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(detail.getByRole("link", { name: /規格\.pdf/ })).toBeVisible();
  await detail.getByRole("button", { name: "刪除檔案 規格.pdf" }).click();
  await expect(detail.getByRole("link", { name: /規格\.pdf/ })).toHaveCount(0);
  expect((await api("DELETE", `/api/rfq/${id}/files/${fid}`, { cookie: ca })).status).toBe(200);
  expect(await db.rfqFile.count({ where: { rfqId: id } })).toBe(1);
  expect((await api("DELETE", `/api/rfq/${id}`, { cookie: ca })).status).toBe(200);
  expect(await db.rfqFile.count({ where: { rfqId: id } })).toBe(0);
});
