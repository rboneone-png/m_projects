import { expect, test } from "@playwright/test";
import { api, createUser, login, loginCookie, mailsTo, sleep, tokenOf, uniqueEmail, waitForMail } from "./helpers";

const changePassword = (cookie: string, currentPassword: string, newPassword: string) =>
  api("POST", "/api/account/password", { cookie, body: { currentPassword, newPassword } });
const requestEmailChange = (cookie: string, newEmail: string, currentPassword: string) =>
  api("POST", "/api/account/email", { cookie, body: { newEmail, currentPassword } });
const confirmEmail = (token: string) => api("POST", "/api/account/email/confirm", { body: { token } });
const me = async (cookie: string) => (await api("GET", "/api/account", { cookie })).body;

test("未登入：帳號 API 401、設定頁導向登入", async () => {
  expect((await api("GET", "/api/account")).status).toBe(401);
  expect((await api("GET", "/settings")).status).toBe(307);
});

test("修改姓名", async () => {
  const u = await createUser();
  const c = await loginCookie(u.email);
  expect((await api("PATCH", "/api/account", { cookie: c, body: { name: "新名字" } })).body.name).toBe("新名字");
  expect((await api("PATCH", "/api/account", { cookie: c, body: { name: " " } })).status).toBe(400);
});

test.describe("修改密碼", () => {
  test("驗證目前密碼；成功後登出其他裝置並寄通知", async () => {
    const u = await createUser();
    const a = await loginCookie(u.email);
    const b = await loginCookie(u.email); // 另一台裝置

    const wrong = await changePassword(a, "wrong-password", "password-two");
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("目前密碼不正確");
    expect((await changePassword(a, u.password, "short")).status).toBe(400);
    expect((await changePassword(a, u.password, u.password)).status).toBe(400);

    const t0 = Date.now();
    expect((await changePassword(a, u.password, "password-two")).status).toBe(200);
    expect((await api("GET", "/api/account", { cookie: a })).status).toBe(200); // 目前裝置保留
    expect((await api("GET", "/api/account", { cookie: b })).status).toBe(401); // 其他裝置登出
    expect((await login(u.email, u.password)).status).toBe(401);
    expect((await login(u.email, "password-two")).status).toBe(200);
    await waitForMail(u.email, "你的 M Projects 密碼已變更", t0);
  });

  test("猜目前密碼會被鎖定", async () => {
    const u = await createUser();
    const c = await loginCookie(u.email);
    const rs = [];
    for (let i = 0; i < 3; i++) rs.push((await changePassword(c, `guess${i}`, "password-x1")).status);
    expect(rs).toEqual([400, 400, 429]);
    expect((await changePassword(c, u.password, "password-x1")).status).toBe(429);
  });
});

test.describe("修改 Email", () => {
  test("確認信寄新信箱、按確認才生效；舊信箱收到通知", async () => {
    const u = await createUser();
    const c = await loginCookie(u.email);
    const newEmail = uniqueEmail("moved");

    expect((await requestEmailChange(c, newEmail, "wrong")).status).toBe(400);
    expect((await requestEmailChange(c, u.email, u.password)).status).toBe(400);

    const t0 = Date.now();
    expect((await requestEmailChange(c, newEmail, u.password)).status).toBe(200);
    const token = tokenOf(await waitForMail(newEmail, "確認變更 M Projects 登入 Email", t0));
    await waitForMail(u.email, "有人申請變更你的 M Projects 登入 Email", t0);

    const html = await (await fetch(`http://localhost:3123/confirm-email?token=${token}`)).text();
    expect(html).toContain(newEmail);
    expect(html).toMatch(/<meta name="referrer" content="no-referrer"/);
    expect((await me(c)).email).toBe(u.email); // 只打開頁面不會生效

    // 變更用連結不能拿去設定密碼
    expect(await (await fetch(`http://localhost:3123/set-password?token=${token}`)).text()).toContain("連結無效");
    expect((await api("POST", "/api/auth/complete", { body: { token, password: "hijack123" } })).status).toBe(400);

    const r = await confirmEmail(token); // 不需登入
    expect(r.status).toBe(200);
    expect((await me(c)).email).toBe(newEmail);
    expect((await login(newEmail, u.password)).status).toBe(200);
    expect((await login(u.email, u.password)).status).toBe(401);
    expect((await confirmEmail(token)).status).toBe(400);
    await waitForMail(u.email, "你的 M Projects 登入 Email 已變更", t0);
  });

  test("新 Email 已被使用時，回應與舊信箱通知都相同", async () => {
    const u = await createUser();
    const taken = await createUser();
    const c = await loginCookie(u.email);
    const free = uniqueEmail("free");
    const t0 = Date.now();
    const a = await requestEmailChange(c, free, u.password);
    const b = await requestEmailChange(c, taken.email, u.password);
    expect(a.status).toBe(200);
    expect(b.body).toEqual(a.body);
    await sleep(500);
    const notices = mailsTo(u.email).filter((m) => m.at >= t0 && m.subject.startsWith("有人申請變更"));
    expect(notices).toHaveLength(2);
    expect(mailsTo(taken.email).some((m) => m.subject.startsWith("確認變更"))).toBe(false);
  });

  test("改 Email 後，寄到舊信箱的重設連結失效，也不會套用到之後註冊舊 Email 的人", async () => {
    const u = await createUser();
    const c = await loginCookie(u.email);
    let t0 = Date.now();
    await api("POST", "/api/auth/forgot", { body: { email: u.email } });
    const oldReset = tokenOf(await waitForMail(u.email, "重設 M Projects 密碼", t0));

    const newEmail = uniqueEmail("moved");
    t0 = Date.now();
    await requestEmailChange(c, newEmail, u.password);
    await confirmEmail(tokenOf(await waitForMail(newEmail, "確認變更 M Projects 登入 Email", t0)));
    expect((await api("POST", "/api/auth/complete", { body: { token: oldReset, password: "hijack123" } })).status).toBe(400);

    // 有人用舊 Email 註冊
    t0 = Date.now();
    await api("POST", "/api/auth/register", { body: { name: "新主人", email: u.email } });
    const signup = tokenOf(await waitForMail(u.email, "完成註冊 M Projects", t0));
    expect((await api("POST", "/api/auth/complete", { body: { token: signup, password: "someone-else1" } })).status).toBe(200);
    expect((await api("POST", "/api/auth/complete", { body: { token: oldReset, password: "hijack123" } })).status).toBe(400);
    expect((await login(u.email, "someone-else1")).status).toBe(200);
  });

  test("確認前新 Email 被別人註冊 → 確認失敗、Email 不變", async () => {
    const u = await createUser();
    const c = await loginCookie(u.email);
    const target = uniqueEmail("race");
    let t0 = Date.now();
    await requestEmailChange(c, target, u.password);
    const token = tokenOf(await waitForMail(target, "確認變更 M Projects 登入 Email", t0));

    t0 = Date.now();
    await api("POST", "/api/auth/register", { body: { name: "搶先者", email: target } });
    await api("POST", "/api/auth/complete", {
      body: { token: tokenOf(await waitForMail(target, "完成註冊 M Projects", t0)), password: "racer-pass1" },
    });

    const r = await confirmEmail(token);
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("已被其他帳號使用");
    expect((await me(c)).email).toBe(u.email);
  });
});
