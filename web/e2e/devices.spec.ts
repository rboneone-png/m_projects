import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, SEED_PASSWORD } from "./helpers";
import { describeUserAgent } from "../src/lib/userAgent";

const UA = {
  chromeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  edgeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
  safariPhone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
};

test("User-Agent 簡化", () => {
  expect(describeUserAgent(UA.chromeWin)).toBe("Chrome · Windows");
  expect(describeUserAgent(UA.edgeWin)).toBe("Edge · Windows");
  expect(describeUserAgent(UA.safariPhone)).toBe("Safari · iPhone");
  expect(describeUserAgent(UA.firefoxLinux)).toBe("Firefox · Linux");
  expect(describeUserAgent(UA.chromeAndroid)).toBe("Chrome · Android");
  expect(describeUserAgent(null)).toBe("未知裝置");
  expect(describeUserAgent("curl/8")).toBe("未知裝置");
});

async function loginAs(email: string, ua: string) {
  const r = await api("POST", "/api/auth/login", { body: { email, password: SEED_PASSWORD }, headers: { "user-agent": ua } });
  expect(r.status).toBe(200);
  return r.cookie!;
}

test("API：列出登入中的裝置（標出目前這個）；登出指定裝置；不能登出自己這個；別人的當作不存在", async () => {
  const u = await createUser({ name: "多裝置" });
  const other = await createUser({ name: "別人" });
  const pc = await loginAs(u.email, UA.chromeWin);
  const phone = await loginAs(u.email, UA.safariPhone);
  const otherCookie = await loginAs(other.email, UA.edgeWin);

  const list = (await api("GET", "/api/account/sessions", { cookie: pc })).body.sessions as { id: string; device: string; current: boolean }[];
  expect(list.map((s) => s.device).sort()).toEqual(["Chrome · Windows", "Safari · iPhone"]);
  expect(list.filter((s) => s.current).map((s) => s.device)).toEqual(["Chrome · Windows"]);
  const phoneId = list.find((s) => !s.current)!.id;
  const pcId = list.find((s) => s.current)!.id;

  expect((await api("DELETE", `/api/account/sessions/${pcId}`, { cookie: pc })).status).toBe(400);
  const otherId = ((await api("GET", "/api/account/sessions", { cookie: otherCookie })).body.sessions as { id: string }[])[0].id;
  expect((await api("DELETE", `/api/account/sessions/${otherId}`, { cookie: pc })).status).toBe(404);
  expect((await api("GET", "/api/account/sessions", { cookie: otherCookie })).status).toBe(200); // 別人的沒被動到

  expect((await api("DELETE", `/api/account/sessions/${phoneId}`, { cookie: pc })).status).toBe(200);
  expect((await api("GET", "/api/account/sessions", { cookie: phone })).status).toBe(401); // 手機被登出了
  expect((await api("GET", "/api/account/sessions", { cookie: pc })).status).toBe(200);
  expect((await api("GET", "/api/account/sessions", { cookie: "" })).status).toBe(401);
});

test("API：登出其他所有裝置，保留目前這個", async () => {
  const u = await createUser({ name: "多裝置" });
  const a = await loginAs(u.email, UA.chromeWin);
  const b = await loginAs(u.email, UA.edgeWin);
  const c = await loginAs(u.email, UA.firefoxLinux);
  expect((await api("DELETE", "/api/account/sessions", { cookie: b })).status).toBe(200);
  expect((await api("GET", "/api/account/sessions", { cookie: a })).status).toBe(401);
  expect((await api("GET", "/api/account/sessions", { cookie: c })).status).toBe(401);
  expect(((await api("GET", "/api/account/sessions", { cookie: b })).body.sessions as unknown[]).length).toBe(1);
  expect(await db.session.count({ where: { userId: u.id } })).toBe(1);
});

test("瀏覽器：帳號設定看得到裝置，逐一登出", async ({ page }) => {
  const u = await createUser({ name: "多裝置" });
  const phone = await loginAs(u.email, UA.safariPhone);
  const pc = await loginAs(u.email, UA.chromeWin);
  await page.context().addCookies([{ name: "session", value: pc.split("=")[1], url: APP }]);
  await page.goto("/settings");
  await expect(page.getByTestId("device")).toHaveCount(2);
  await expect(page.getByTestId("device").filter({ hasText: "目前這個" })).toContainText("Chrome · Windows");
  await page.getByRole("button", { name: "登出 Safari · iPhone" }).click();
  await expect(page.getByTestId("device")).toHaveCount(1);
  expect((await api("GET", "/api/account/sessions", { cookie: phone })).status).toBe(401);
  await expect(page.getByRole("button", { name: "登出其他所有裝置" })).toHaveCount(0);
});
