import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, login, loginCookie, TRUSTED_IP_APP, tokenOf, uniqueEmail, waitForMail } from "./helpers";

// 模擬的 Google：e2e/mock-google.mjs（只有 APP 這台伺服器啟用 Google 登入）
const GOOGLE = "http://localhost:4012";

type Profile = {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
  cancel?: boolean;
  badNonce?: boolean;
  badAud?: boolean;
  badIss?: boolean;
  expired?: boolean;
};

let subSeq = 0;
const googleUser = (over: Partial<Profile> = {}): Profile => ({
  sub: `g-${Date.now()}-${++subSeq}`,
  email: uniqueEmail("g").replace("example.com", "gmail.com"),
  email_verified: true,
  name: "Google 使用者",
  ...over,
});

/** 把 Set-Cookie 轉成 Cookie 標頭（只取 name=value） */
const cookiePairs = (h: Headers) => h.getSetCookie().map((c) => c.split(";")[0]);
const cookieValue = (pairs: string[], name: string) => pairs.find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1);

/**
 * 走一次完整流程：開始登入 → 模擬 Google 同意 → 回呼。
 * tamper 可在回呼前竄改網址或 cookie，用來測試攻擊情境。
 */
async function googleFlow(
  profile: Profile,
  opts: {
    session?: string;
    mode?: "link";
    next?: string;
    tamper?: (callback: URL, oauthCookie: string) => { callback: URL; oauthCookie?: string };
  } = {},
) {
  await fetch(`${GOOGLE}/__profile`, { method: "POST", body: JSON.stringify(profile) });
  const q = new URLSearchParams();
  if (opts.mode) q.set("mode", opts.mode);
  if (opts.next) q.set("next", opts.next);
  const start = await fetch(`${APP}/api/auth/google?${q}`, {
    redirect: "manual",
    headers: opts.session ? { cookie: opts.session } : {},
  });
  const authorize = start.headers.get("location")!;
  if (!authorize.startsWith(GOOGLE)) return { location: new URL(authorize, APP), session: undefined };
  let oauthCookie = cookiePairs(start.headers).find((c) => c.startsWith("oauth_google="))!;

  const consent = await fetch(authorize, { redirect: "manual" });
  let callback = new URL(consent.headers.get("location")!);
  if (opts.tamper) ({ callback, oauthCookie = oauthCookie } = opts.tamper(callback, oauthCookie));

  const cookie = [oauthCookie, opts.session].filter(Boolean).join("; ");
  const done = await fetch(callback, { redirect: "manual", headers: cookie ? { cookie } : {} });
  const set = cookiePairs(done.headers);
  const session = cookieValue(set, "session");
  return { location: new URL(done.headers.get("location")!, APP), session: session ? `session=${session}` : undefined };
}

const me = async (cookie: string) => (await api("GET", "/api/account", { cookie })).body;

test.describe("Google 登入", () => {
  test("第一次登入：建立帳號（沒有密碼）並導回原頁面", async () => {
    const g = googleUser({ name: "小明" });
    const r = await googleFlow(g, { next: "/settings" });
    expect(r.location.pathname).toBe("/settings");
    expect(r.session).toBeTruthy();
    const u = await me(r.session!);
    expect(u).toMatchObject({ email: g.email, name: "小明" });

    const row = await db.user.findUniqueOrThrow({ where: { email: g.email }, include: { oauthAccounts: true } });
    expect(row.passwordHash).toBeNull();
    expect(row.oauthAccounts[0]).toMatchObject({ provider: "google", providerAccountId: g.sub });
    expect((await login(g.email, "anything")).status).toBe(401); // 沒有密碼，不能用密碼登入
  });

  test("再次登入是同一個帳號；以 Google ID 對應，Google 改 Email 也不影響", async () => {
    const g = googleUser();
    const first = await googleFlow(g);
    const again = await googleFlow({ ...g, email: uniqueEmail("renamed").replace("example.com", "gmail.com") });
    expect((await me(again.session!)).id).toBe((await me(first.session!)).id);
  });

  test("授權請求使用 APP_URL 回呼、PKCE S256、openid 範圍", async () => {
    await googleFlow(googleUser());
    const last = await (await fetch(`${GOOGLE}/__last`)).json();
    expect(last.redirect_uri).toBe(`${APP}/api/auth/google/callback`);
    expect(last.code_challenge_method).toBe("S256");
    expect(last.scope).toBe("openid email profile");
    expect(last.state.length).toBeGreaterThan(20);
    expect(last.nonce.length).toBeGreaterThan(10);
  });

  test("不開放自行註冊：Google 不能建立新帳號；已連結的人照常登入；重新開放後可以", async () => {
    const known = googleUser();
    const first = await googleFlow(known);
    expect(first.session).toBeTruthy();

    await db.setting.upsert({ where: { key: "auth.registration" }, create: { key: "auth.registration", value: "closed" }, update: { value: "closed" } });
    try {
      const stranger = googleUser();
      const r = await googleFlow(stranger);
      expect(r.session).toBeUndefined();
      expect(r.location.pathname + r.location.search).toBe("/login?error=google_registration_closed");
      expect(await db.user.count({ where: { email: stranger.email } })).toBe(0);

      const again = await googleFlow(known); // 已連結的帳號不受影響
      expect((await me(again.session!)).email).toBe(known.email);
    } finally {
      await db.setting.delete({ where: { key: "auth.registration" } });
    }
    expect((await googleFlow(googleUser())).session).toBeTruthy();
  });

  test("Email 已有密碼帳號 → 不自動合併", async () => {
    const existing = await createUser();
    const r = await googleFlow(googleUser({ email: existing.email }));
    expect(r.session).toBeUndefined();
    expect(r.location.pathname + r.location.search).toBe("/login?error=google_email_exists");
    expect(await db.oAuthAccount.count({ where: { userId: existing.id } })).toBe(0);
  });

  test("Google Email 未驗證 → 拒絕", async () => {
    const r = await googleFlow(googleUser({ email_verified: false }));
    expect(r.session).toBeUndefined();
    expect(r.location.search).toBe("?error=google_unverified");
  });

  test("使用者在 Google 取消 → 顯示已取消", async () => {
    const r = await googleFlow(googleUser({ cancel: true }));
    expect(r.session).toBeUndefined();
    expect(r.location.search).toBe("?error=google_cancelled");
  });

  for (const [name, over] of [
    ["nonce 不符（重放）", { badNonce: true }],
    ["aud 不是我們的 client", { badAud: true }],
    ["iss 不是 Google", { badIss: true }],
    ["id_token 已過期", { expired: true }],
  ] as const) {
    test(`id_token 驗證：${name} → 拒絕`, async () => {
      const g = googleUser(over);
      const r = await googleFlow(g);
      expect(r.session).toBeUndefined();
      expect(r.location.search).toBe("?error=google_failed");
      expect(await db.user.count({ where: { email: g.email } })).toBe(0);
    });
  }

  test("state 被竄改（CSRF）→ 拒絕", async () => {
    const r = await googleFlow(googleUser(), {
      tamper: (cb) => {
        cb.searchParams.set("state", "attacker-state");
        return { callback: cb };
      },
    });
    expect(r.session).toBeUndefined();
    expect(r.location.search).toBe("?error=google_failed");
  });

  test("沒有發起登入的 cookie（攻擊者把自己的回呼連結丟給受害者）→ 拒絕", async () => {
    const r = await googleFlow(googleUser(), { tamper: (cb) => ({ callback: cb, oauthCookie: "" }) });
    expect(r.session).toBeUndefined();
    expect(r.location.search).toBe("?error=google_failed");
  });

  test("PKCE：code_verifier 不對 → Google 拒絕換 token", async () => {
    const r = await googleFlow(googleUser(), {
      tamper: (cb, oauthCookie) => {
        const raw = oauthCookie.slice("oauth_google=".length);
        const s = JSON.parse(Buffer.from(raw, "base64url").toString());
        s.verifier = "attacker-verifier";
        return { callback: cb, oauthCookie: `oauth_google=${Buffer.from(JSON.stringify(s)).toString("base64url")}` };
      },
    });
    expect(r.session).toBeUndefined();
    expect(r.location.search).toBe("?error=google_failed");
  });

  test("next 參數不能導到外部網站", async () => {
    for (const next of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
      const r = await googleFlow(googleUser(), { next });
      expect(r.location.origin).toBe(APP);
      expect(r.location.pathname).toBe("/");
    }
  });

  test("未設定 Google 時：不顯示按鈕、端點回提示", async () => {
    const html = await (await fetch(`${TRUSTED_IP_APP}/login`)).text();
    expect(html).not.toContain("使用 Google");
    const r = await fetch(`${TRUSTED_IP_APP}/api/auth/google`, { redirect: "manual" });
    expect(r.headers.get("location")).toContain("/login?error=google_not_configured");
  });
});

test.describe("連結 Google", () => {
  test("已登入的密碼帳號可連結，之後能用 Google 登入同一帳號，並寄出通知", async () => {
    const u = await createUser();
    const session = await loginCookie(u.email);
    const g = googleUser();
    const t0 = Date.now();
    const r = await googleFlow(g, { mode: "link", session });
    expect(r.location.pathname + r.location.search).toBe("/settings?google=linked");
    await waitForMail(u.email, "你的 M Projects 帳號已連結 Google", t0);

    const viaGoogle = await googleFlow(g);
    expect((await me(viaGoogle.session!)).id).toBe(u.id);
  });

  test("未登入不能連結", async () => {
    const r = await googleFlow(googleUser(), { mode: "link" });
    expect(r.location.pathname).toBe("/login");
  });

  test("已連結到別人的 Google 帳號不能再連結", async () => {
    const g = googleUser();
    await googleFlow(g); // 先被別人用來建立帳號
    const u = await createUser();
    const r = await googleFlow(g, { mode: "link", session: await loginCookie(u.email) });
    expect(r.location.search).toBe("?google=linked_elsewhere");
    expect(await db.oAuthAccount.count({ where: { userId: u.id } })).toBe(0);
  });

  test("一個帳號只能連結一個 Google 帳號", async () => {
    const u = await createUser();
    const session = await loginCookie(u.email);
    await googleFlow(googleUser(), { mode: "link", session });
    const r = await googleFlow(googleUser(), { mode: "link", session });
    expect(r.location.search).toBe("?google=already_linked");
  });
});

test.describe("只用 Google 登入的帳號", () => {
  test("不能改密碼／取消連結；用忘記密碼設定後即可，取消連結需目前密碼", async () => {
    const g = googleUser();
    const { session } = await googleFlow(g);

    const pw = await api("POST", "/api/account/password", { cookie: session, body: { currentPassword: "", newPassword: "newpass123" } });
    expect(pw.status).toBe(400);
    expect(pw.body.error).toContain("忘記密碼");
    expect((await api("DELETE", "/api/account/google", { cookie: session, body: { currentPassword: "" } })).status).toBe(400);

    // 用忘記密碼設定密碼
    const t0 = Date.now();
    await api("POST", "/api/auth/forgot", { body: { email: g.email } });
    const token = tokenOf(await waitForMail(g.email, "重設 M Projects 密碼", t0));
    expect((await api("POST", "/api/auth/complete", { body: { token, password: "mypassword1" } })).status).toBe(200);
    const pwSession = await loginCookie(g.email, "mypassword1");

    expect((await api("DELETE", "/api/account/google", { cookie: pwSession, body: { currentPassword: "wrong" } })).status).toBe(400);
    expect((await api("DELETE", "/api/account/google", { cookie: pwSession, body: { currentPassword: "mypassword1" } })).status).toBe(200);

    // 取消連結後，同一個 Google 帳號登入不會自動接回（Email 已有帳號）
    const r = await googleFlow(g);
    expect(r.location.search).toBe("?error=google_email_exists");
  });
});

test("瀏覽器：點「使用 Google 登入」完成登入", async ({ page }) => {
  const g = googleUser({ name: "瀏覽器測試" });
  await fetch(`${GOOGLE}/__profile`, { method: "POST", body: JSON.stringify(g) });
  await page.goto("/login");
  await page.click("text=使用 Google 登入");
  await page.waitForURL(`${APP}/`);
  await expect(page.locator("header").getByText("瀏覽器測試")).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByText(`已連結：${g.email}`)).toBeVisible();
  await expect(page.getByText("你目前用 Google 登入，還沒有密碼").first()).toBeVisible();
});

test("瀏覽器：Email 已有帳號時顯示說明", async ({ page }) => {
  const existing = await createUser();
  await fetch(`${GOOGLE}/__profile`, { method: "POST", body: JSON.stringify(googleUser({ email: existing.email })) });
  await page.goto("/login");
  await page.click("text=使用 Google 登入");
  await page.waitForURL(/error=google_email_exists/);
  await expect(page.getByText("這個 Email 已經有帳號")).toBeVisible();
});
