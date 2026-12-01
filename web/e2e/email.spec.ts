import { expect, test } from "@playwright/test";
import { api, createUser, db, linkOf, login, loginCookie, mailsTo, sleep, tokenOf, uniqueEmail, waitForMail } from "./helpers";

const complete = (token: string, password: string) => api("POST", "/api/auth/complete", { body: { token, password } });
const page = async (path: string) => (await fetch(`http://localhost:3123${path}`)).text();

test.describe("註冊（Email 驗證）", () => {
  test("新 Email 與已註冊 Email 的回應完全相同，各自收到對應的信", async () => {
    const fresh = uniqueEmail("new");
    const existing = await createUser();
    const t0 = Date.now();
    const r1 = await api("POST", "/api/auth/register", { body: { name: "Zoe", email: fresh } });
    const r2 = await api("POST", "/api/auth/register", { body: { name: "冒充者", email: existing.email } });

    expect(r1.status).toBe(200);
    expect(r1.cookie).toBeUndefined(); // 還沒建立帳號，不會登入
    expect(r2.status).toBe(r1.status);
    expect(r2.body).toEqual(r1.body);

    const m1 = await waitForMail(fresh, "完成註冊 M Projects", t0);
    await waitForMail(existing.email, "你已經有 M Projects 帳號", t0);
    expect(linkOf(m1)).toMatch(/^http:\/\/localhost:3123\/set-password\?token=/); // 使用 APP_URL
    expect((await login(fresh, "zoepassword1")).status).toBe(401);
  });

  test("點連結設定密碼後建立帳號並登入；連結只能用一次", async () => {
    const email = uniqueEmail("zoe");
    const t0 = Date.now();
    await api("POST", "/api/auth/register", { body: { name: "Zoe", email } });
    const token = tokenOf(await waitForMail(email, "完成註冊 M Projects", t0));

    expect(await page("/set-password?token=bad")).toContain("連結無效");
    const html = await page(`/set-password?token=${token}`);
    expect(html).toContain("完成註冊");
    expect(html).toContain(email);
    expect(html).toMatch(/<meta name="referrer" content="no-referrer"/);

    expect((await complete(token, "short")).status).toBe(400);
    const done = await complete(token, "zoepassword1");
    expect(done.status).toBe(200);
    expect(done.body.name).toBe("Zoe");
    expect((await api("GET", "/api/projects", { cookie: done.cookie })).status).toBe(200);
    expect((await complete(token, "zoepassword2")).status).toBe(400);
    expect((await login(email, "zoepassword1")).status).toBe(200);
  });

  test("重新申請會讓舊連結失效", async () => {
    const email = uniqueEmail("kim");
    let t0 = Date.now();
    await api("POST", "/api/auth/register", { body: { name: "Kim", email } });
    const t1 = tokenOf(await waitForMail(email, "完成註冊 M Projects", t0));
    await sleep(5);
    t0 = Date.now();
    await api("POST", "/api/auth/register", { body: { name: "Kim", email } });
    const t2 = tokenOf(await waitForMail(email, "完成註冊 M Projects", t0));
    expect((await complete(t1, "kimpassword1")).status).toBe(400);
    expect((await complete(t2, "kimpassword1")).status).toBe(200);
  });

  test("同一個 Email 每小時最多收 3 封", async () => {
    const email = uniqueEmail("spam");
    const rs = [];
    for (let i = 0; i < 4; i++) rs.push((await api("POST", "/api/auth/register", { body: { name: "S", email } })).status);
    expect(rs).toEqual([200, 200, 200, 429]);
  });
});

test.describe("忘記密碼", () => {
  test("存在與不存在的 Email 回應相同；不存在的不寄信", async () => {
    const u = await createUser();
    const ghost = uniqueEmail("ghost");
    const t0 = Date.now();
    const a = await api("POST", "/api/auth/forgot", { body: { email: u.email } });
    const b = await api("POST", "/api/auth/forgot", { body: { email: ghost } });
    expect(a.status).toBe(200);
    expect(b.body).toEqual(a.body);
    await waitForMail(u.email, "重設 M Projects 密碼", t0);
    await sleep(300);
    expect(mailsTo(ghost)).toHaveLength(0);
  });

  test("重設密碼：登出所有裝置、解除鎖定、連結只能用一次", async () => {
    const u = await createUser();
    const oldSession = await loginCookie(u.email);
    for (let i = 0; i < 3; i++) await login(u.email, "wrong-password");
    expect((await login(u.email)).status).toBe(429); // 已鎖定

    const t0 = Date.now();
    await api("POST", "/api/auth/forgot", { body: { email: u.email } });
    const token = tokenOf(await waitForMail(u.email, "重設 M Projects 密碼", t0));
    const r = await complete(token, "newpassword9");
    expect(r.status).toBe(200);
    expect(r.cookie).toBeTruthy();

    expect((await api("GET", "/api/projects", { cookie: oldSession })).status).toBe(401);
    expect((await login(u.email, u.password)).status).toBe(401);
    expect((await login(u.email, "newpassword9")).status).toBe(200);
    expect((await complete(token, "another-pass1")).status).toBe(400);
  });

  test("過期連結無效；資料庫只存 token 雜湊", async () => {
    const u = await createUser();
    const t0 = Date.now();
    await api("POST", "/api/auth/forgot", { body: { email: u.email } });
    const token = tokenOf(await waitForMail(u.email, "重設 M Projects 密碼", t0));
    const stored = await db.emailToken.findMany({ where: { email: u.email } });
    expect(stored.every((t) => t.tokenHash !== token && t.tokenHash.length === 64)).toBe(true);

    await db.emailToken.updateMany({ where: { email: u.email, usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await complete(token, "newpassword9")).status).toBe(400);
  });

  test("偽造 Host 標頭不影響信中連結", async () => {
    const u = await createUser();
    const t0 = Date.now();
    await api("POST", "/api/auth/forgot", {
      body: { email: u.email },
      headers: { "x-forwarded-host": "evil.example" },
    });
    const m = await waitForMail(u.email, "重設 M Projects 密碼", t0);
    expect(linkOf(m)).toMatch(/^http:\/\/localhost:3123\//);
  });
});
