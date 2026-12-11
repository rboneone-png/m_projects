import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, login, loginCookie, uniqueEmail } from "./helpers";

const ADMIN = "admin-e2e@example.com"; // 與 playwright.config.ts 的 ADMIN_EMAILS 相同
async function adminCookie() {
  if (!(await db.user.findUnique({ where: { email: ADMIN } }))) {
    const c = await createUser({ name: "站長" });
    await db.user.update({ where: { id: c.id }, data: { email: ADMIN } });
  }
  return loginCookie(ADMIN);
}
const R = () => Math.random().toString(36).slice(2, 8);

test.afterEach(async () => {
  // 角色設定屬於測試資料：把站長還原成沿用舊規則，避免影響其他測試檔
  await db.user.updateMany({ where: { email: ADMIN }, data: { role: null } });
});

test("API：新增使用者（含初始密碼可登入）、重複 Email 409、驗證、只有管理者能用", async () => {
  const admin = await adminCookie();
  const email = uniqueEmail("added");
  const r = await api("POST", "/api/admin/users", { cookie: admin, body: { name: "  新人  ", email: email.toUpperCase().replace("@EXAMPLE.COM", "@example.com"), role: "user", password: "Passw0rd-added-1" } });
  expect(r.status).toBe(201);
  expect(r.body).toMatchObject({ name: "新人", email, role: "user" });
  expect((await login(email, "Passw0rd-added-1")).status).toBe(200);
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "x", email } })).status).toBe(409);
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "x", email: "bad" } })).status).toBe(400);
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "x", email: uniqueEmail(), password: "short" } })).status).toBe(400);
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "x", email: uniqueEmail(), role: "root" } })).status).toBe(400);
  // 沒填密碼：帳號存在但還不能用密碼登入
  const e2 = uniqueEmail("nopw");
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "沒密碼", email: e2 } })).status).toBe(201);
  expect((await login(e2, "anything-12345")).status).toBe(401);

  const plain = await loginCookie((await createUser()).email);
  expect((await api("POST", "/api/admin/users", { cookie: plain, body: { name: "x", email: uniqueEmail() } })).status).toBe(404);
  expect((await api("POST", "/api/admin/users", { body: { name: "x", email: uniqueEmail() } })).status).toBe(401);
});

test("API：設定角色——升為管理者後能用管理功能、降回去就不行；不能降自己；至少保留一位管理者", async () => {
  const admin = await adminCookie();
  const u = await createUser({ name: "候選" });
  const uc = await loginCookie(u.email);
  expect((await api("GET", "/api/admin/users/export", { cookie: uc })).status).toBe(404);

  expect((await api("PATCH", `/api/admin/users/${u.id}`, { cookie: admin, body: { role: "admin" } })).body.role).toBe("admin");
  expect((await api("GET", "/api/admin/users/export", { cookie: uc })).status).toBe(200);

  expect((await api("PATCH", `/api/admin/users/${u.id}`, { cookie: admin, body: { role: "user" } })).status).toBe(200);
  expect((await api("GET", "/api/admin/users/export", { cookie: uc })).status).toBe(404);

  const self = await db.user.findUniqueOrThrow({ where: { email: ADMIN } });
  const down = await api("PATCH", `/api/admin/users/${self.id}`, { cookie: admin, body: { role: "user" } });
  expect(down.status).toBe(409);
  expect((await api("PATCH", `/api/admin/users/${u.id}`, { cookie: admin, body: { role: "root" } })).status).toBe(400);
  expect((await api("PATCH", "/api/admin/users/nope", { cookie: admin, body: { role: "user" } })).status).toBe(404);
});

test("API：被明確設為「使用者」的舊管理者失去權限，且不能因此讓網站沒有管理者", async () => {
  const admin = await adminCookie();
  const second = await createUser({ name: "第二位" });
  await api("PATCH", `/api/admin/users/${second.id}`, { cookie: admin, body: { role: "admin" } });
  const sc = await loginCookie(second.email);
  const self = await db.user.findUniqueOrThrow({ where: { email: ADMIN } });
  // 第二位把站長降級 → 站長失去管理權
  expect((await api("PATCH", `/api/admin/users/${self.id}`, { cookie: sc, body: { role: "user" } })).status).toBe(200);
  expect((await api("GET", "/api/admin/users/export", { cookie: admin })).status).toBe(404);
  // 現在只剩第二位：不能刪、不能降自己
  expect((await api("PATCH", `/api/admin/users/${second.id}`, { cookie: sc, body: { role: "user" } })).status).toBe(409);
  expect((await api("DELETE", `/api/admin/users/${second.id}`, { cookie: sc })).status).toBe(409);
  // 還原：第二位把站長升回
  await api("PATCH", `/api/admin/users/${self.id}`, { cookie: sc, body: { role: "admin" } });
  expect((await api("GET", "/api/admin/users/export", { cookie: admin })).status).toBe(200);
});

test("API：修改姓名與 Email（重複 409）；刪除使用者（不能刪自己、唯一擁有者的專案要先處理）", async () => {
  const admin = await adminCookie();
  const a = await createUser({ name: "舊名" });
  const b = await createUser({ name: "另一人" });
  const newEmail = uniqueEmail("renamed");
  const ok = await api("PATCH", `/api/admin/users/${a.id}`, { cookie: admin, body: { name: "新名", email: newEmail } });
  expect(ok.body).toMatchObject({ name: "新名", email: newEmail });
  expect((await api("PATCH", `/api/admin/users/${a.id}`, { cookie: admin, body: { email: b.email } })).status).toBe(409);

  const p = await db.project.create({ data: { name: `獨有${R()}`, members: { create: { userId: a.id, role: "owner" } } } });
  const blocked = await api("DELETE", `/api/admin/users/${a.id}`, { cookie: admin });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error).toContain("唯一的擁有者");
  await db.projectMember.create({ data: { projectId: p.id, userId: b.id, role: "owner" } }); // 有別的擁有者就能刪
  const t = await db.task.create({ data: { projectId: p.id, title: "他的任務", assigneeId: a.id } });
  expect((await api("DELETE", `/api/admin/users/${a.id}`, { cookie: admin })).status).toBe(200);
  expect(await db.user.findUnique({ where: { id: a.id } })).toBeNull();
  expect((await db.task.findUniqueOrThrow({ where: { id: t.id } })).assigneeId).toBeNull(); // 任務保留

  const self = await db.user.findUniqueOrThrow({ where: { email: ADMIN } });
  expect((await api("DELETE", `/api/admin/users/${self.id}`, { cookie: admin })).status).toBe(409);
  expect((await api("DELETE", "/api/admin/users/nope", { cookie: admin })).status).toBe(404);
  const plain = await loginCookie((await createUser()).email);
  expect((await api("DELETE", `/api/admin/users/${b.id}`, { cookie: plain })).status).toBe(404);
});

test("API：匯出 CSV 與匯入（預覽不寫入、新增／更新、錯誤列略過、自己不能被降級）", async () => {
  const admin = await adminCookie();
  const exp = await fetch(`${APP}/api/admin/users/export`, { headers: { cookie: admin } });
  expect(exp.status).toBe(200);
  expect(exp.headers.get("content-disposition")).toContain("users.csv");
  const text = await exp.text();
  expect(text).toContain("姓名,Email,角色,職能,建立時間");
  expect(text).toContain(`${ADMIN},管理者,`);
  expect(text).not.toMatch(/scrypt/); // 不含密碼雜湊

  const x = R();
  const e1 = `imp1-${x}@example.com`, e2 = `imp2-${x}@example.com`;
  const exist = await createUser({ name: "原名" });
  const csv = `姓名,Email,角色\n匯入一,${e1},使用者\n匯入二,${e2},管理者\n改名了,${exist.email},管理者\n壞信箱,not-mail,使用者\n亂角色,x-${x}@example.com,老大\n站長,${ADMIN},使用者\n匯入一,${e1},使用者`;
  const prev = await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv, dryRun: true } });
  expect(prev.body).toMatchObject({ created: 2, updated: 1, dryRun: true });
  expect(prev.body.errors.map((e: { row: number }) => e.row)).toEqual([5, 6, 7, 8]);
  expect(await db.user.findUnique({ where: { email: e1 } })).toBeNull(); // 預覽不寫入

  const run = await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv } });
  expect(run.body).toMatchObject({ created: 2, updated: 1, dryRun: false });
  expect(await db.user.findUnique({ where: { email: e1 } })).toMatchObject({ name: "匯入一", role: "user", passwordHash: null });
  expect((await db.user.findUniqueOrThrow({ where: { email: e2 } })).role).toBe("admin");
  expect(await db.user.findUniqueOrThrow({ where: { id: exist.id } })).toMatchObject({ name: "改名了", role: "admin" });

  expect((await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv: "姓名\n只有姓名" } })).status).toBe(400);
  const plain = await loginCookie((await createUser()).email);
  expect((await api("POST", "/api/admin/users/import", { cookie: plain, body: { csv } })).status).toBe(404);
});

test("瀏覽器：新增、改角色、編輯、刪除使用者，並看得到匯入匯出", async ({ page, context }) => {
  await adminCookie();
  await context.addCookies([{ name: "session", value: (await loginCookie(ADMIN)).split("=")[1], url: APP }]);
  const x = R();
  const email = `ui-${x}@example.com`;
  await page.goto("/admin/users");
  await expect(page.getByRole("link", { name: "⬇️ 匯出使用者清單" })).toBeVisible();

  await page.getByLabel("新帳號名稱").fill(`介面${x}`);
  await page.getByLabel("新帳號信箱").fill(email);
  await page.getByRole("region", { name: "新增使用者" }).getByRole("button", { name: "新增", exact: true }).click();
  const row = page.getByTestId("user").filter({ hasText: email });
  await expect(row).toBeVisible();

  await row.getByLabel(`介面${x} 的角色`).selectOption("admin");
  await expect(row.getByLabel(`介面${x} 的角色`)).toHaveValue("admin");
  await page.reload();
  await expect(page.getByTestId("user").filter({ hasText: email }).getByLabel(`介面${x} 的角色`)).toHaveValue("admin");

  await row.getByRole("button", { name: `編輯 介面${x}` }).click();
  await page.getByLabel(`介面${x} 的名稱`).fill(`改過${x}`);
  await page.getByRole("button", { name: "儲存" }).click(); // 編輯中 Email 在輸入框內，列的文字篩選會暫時對不到
  await expect(page.getByTestId("user").filter({ hasText: email })).toContainText(`改過${x}`);

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("user").filter({ hasText: email }).getByRole("button", { name: `刪除 改過${x}` }).click();
  await expect(page.getByTestId("user").filter({ hasText: email })).toHaveCount(0);

  // 匯入預覽
  await page.getByLabel("使用者 CSV 內容").fill(`姓名,Email,角色\n預覽,pv-${x}@example.com,使用者`);
  await page.getByRole("button", { name: "預覽" }).click();
  await expect(page.getByTestId("user-import-result")).toContainText("新增 1、更新 0、略過 0");
});

test("職能：新增時設定、修改、清除；超過 40 字 400；匯出匯入帶職能（有欄但留空＝清除，沒有這欄＝不動）", async () => {
  const admin = await adminCookie();
  const x = R();
  const e = `job-${x}@example.com`;
  const c = await api("POST", "/api/admin/users", { cookie: admin, body: { name: "有職能", email: e, jobFunction: "  機構設計  " } });
  expect(c.body.jobFunction).toBe("機構設計");
  expect((await api("POST", "/api/admin/users", { cookie: admin, body: { name: "太長", email: `l-${x}@example.com`, jobFunction: "長".repeat(41) } })).status).toBe(400);
  expect((await api("PATCH", `/api/admin/users/${c.body.id}`, { cookie: admin, body: { jobFunction: "品保" } })).body.jobFunction).toBe("品保");
  expect((await api("PATCH", `/api/admin/users/${c.body.id}`, { cookie: admin, body: { name: "改名" } })).body.jobFunction).toBe("品保"); // 沒帶就不動
  const plain = await loginCookie((await createUser()).email);
  expect((await api("PATCH", `/api/admin/users/${c.body.id}`, { cookie: plain, body: { jobFunction: "駭客" } })).status).toBe(404);

  const exp = await (await fetch(`${APP}/api/admin/users/export`, { headers: { cookie: admin } })).text();
  expect(exp).toContain(`改名,${e},使用者,品保,`);

  // 匯入：有職能欄 → 更新；留空 → 清除
  await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv: `姓名,Email,職能\n改名,${e},模具\n新人,n-${x}@example.com,製程` } });
  expect((await db.user.findUniqueOrThrow({ where: { email: e } })).jobFunction).toBe("模具");
  expect((await db.user.findUniqueOrThrow({ where: { email: `n-${x}@example.com` } })).jobFunction).toBe("製程");
  await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv: `姓名,Email\n改名,${e}` } });
  expect((await db.user.findUniqueOrThrow({ where: { email: e } })).jobFunction).toBe("模具"); // 沒有職能欄：不動
  await api("POST", "/api/admin/users/import", { cookie: admin, body: { csv: `姓名,Email,職能\n改名,${e},` } });
  expect((await db.user.findUniqueOrThrow({ where: { email: e } })).jobFunction).toBe(""); // 有欄但留空：清除
});

test("瀏覽器：新增時填職能、列表顯示標籤、編輯修改", async ({ page, context }) => {
  await adminCookie();
  await context.addCookies([{ name: "session", value: (await loginCookie(ADMIN)).split("=")[1], url: APP }]);
  const x = R();
  const email = `jf-${x}@example.com`;
  await page.goto("/admin/users");
  await page.getByLabel("新帳號名稱").fill(`職能${x}`);
  await page.getByLabel("新帳號信箱").fill(email);
  await page.getByLabel("新帳號職能").fill("機構設計");
  await page.getByRole("region", { name: "新增使用者" }).getByRole("button", { name: "新增", exact: true }).click();
  const row = () => page.getByTestId("user").filter({ hasText: `職能${x}` });
  await expect(row().getByTestId("job")).toHaveText("機構設計");
  await row().getByRole("button", { name: `編輯 職能${x}` }).click();
  await page.getByLabel(`職能${x} 的職能`).fill("品保");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(row().getByTestId("job")).toHaveText("品保");
});

test("機構專案人員＝管理裡的使用者：下拉選項來自使用者；使用者改名連動案子；人力負荷以使用者為準；機構專案不能再增刪人員", async ({ page, context }) => {
  const admin = await adminCookie();
  const x = R();
  const u = await createUser({ name: `機構人${x}` });
  await db.user.update({ where: { id: u.id }, data: { jobFunction: "模具" } });
  const code = `PX-${x}`;
  const proj = await db.mechProject.create({ data: { code, name: `人員案${x}`, pm: `機構人${x}`, owner: `舊名${x}`, due: "2099-01-01", tasks: { create: [{ name: "工作", s: "2099-01-01", e: "2099-01-02", owner: `機構人${x}`, order: 0 }] } } });

  await context.addCookies([{ name: "session", value: admin.split("=")[1], url: APP }]);
  // 專案詳情：PM／負責人是下拉選單，選項是使用者；案子上舊名字保留為選項
  await page.goto(`/mech/${proj.id}`);
  const pm = page.getByLabel("PM", { exact: true });
  await expect(pm.locator("option", { hasText: `機構人${x}` })).toHaveCount(1);
  await expect(page.getByLabel("負責人", { exact: true })).toHaveValue(`舊名${x}`);
  await expect(page.getByLabel("負責人", { exact: true }).locator("option", { hasText: `機構人${x}` })).toHaveCount(1);
  const other = await createUser({ name: `另一位${x}` });
  await page.reload();
  await page.getByLabel("負責人", { exact: true }).selectOption(`另一位${x}`);
  await expect.poll(async () => (await db.mechProject.findUniqueOrThrow({ where: { id: proj.id } })).owner).toBe(`另一位${x}`);
  void other;

  // 看板的新增專案：PM 是下拉選單
  await page.goto("/mech");
  await page.getByRole("button", { name: /新增專案/ }).click();
  await expect(page.getByRole("form", { name: "新增專案" }).getByLabel("PM").locator("option", { hasText: `機構人${x}` })).toHaveCount(1);
  await page.getByRole("button", { name: "取消" }).click();

  // 人力負荷：列出使用者與職能；案子上不是使用者的名字標「非使用者」；沒有新增／移除人員
  await page.goto("/mech/workload");
  await db.mechProject.update({ where: { id: proj.id }, data: { owner: `舊名${x}` } });
  await page.reload();
  const row = page.getByTestId("person-row").filter({ hasText: `機構人${x}` });
  await expect(row).toContainText("模具");
  await expect(row.getByTestId("person-total")).toHaveText("1");
  await expect(page.getByTestId("person-row").filter({ hasText: `舊名${x}` })).toContainText("非使用者");
  await expect(page.getByRole("button", { name: "新增人員" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "移除" })).toHaveCount(0);
  expect((await api("POST", "/api/mech/people", { cookie: admin, body: { name: "x" } })).status).toBe(404); // API 已移除

  // 使用者改名 → 案子 PM／工作項目負責人跟著改
  expect((await api("PATCH", `/api/admin/users/${u.id}`, { cookie: admin, body: { name: `新名${x}` } })).status).toBe(200);
  expect((await db.mechProject.findUniqueOrThrow({ where: { id: proj.id } })).pm).toBe(`新名${x}`);
  expect((await db.mechTask.findFirstOrThrow({ where: { projectId: proj.id } })).owner).toBe(`新名${x}`);
});
