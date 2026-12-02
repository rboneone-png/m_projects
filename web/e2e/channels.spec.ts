import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, sleep } from "./helpers";
import { checkWebhookUrl, isPrivateIp, kindUrlError } from "../src/lib/netGuard";

const LOG = path.resolve("e2e/.tmp/webhook.log");
type Hit = { path: string; authorization: string | null; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const hits = (prefix: string): Hit[] =>
  (fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []).filter((h: Hit) => h.path.startsWith(prefix));
const waitHits = async (prefix: string, n: number) => {
  for (let i = 0; i < 50; i++) {
    if (hits(prefix).length >= n) return hits(prefix);
    await sleep(100);
  }
  return hits(prefix);
};
const HOOK = "http://localhost:4014";
const uid = () => Math.random().toString(36).slice(2, 10);
const add = (cookie: string, body: object) => api("POST", "/api/account/channels", { cookie, body });

test("網址檢查：只准公開的 https；擋內網、帳密、自訂連接埠", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.5", "172.16.0.1", "172.31.255.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateIp(ip), ip).toBe(true);
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1"]) expect(isPrivateIp(ip), ip).toBe(false);
  const bad = ["http://example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x", "https://10.0.0.1/x", "https://intranet/x", "https://nas.local/x", "https://example.com:8443/x", "https://u:p@example.com/x", "ftp://example.com", "not a url"];
  for (const u of bad) expect(checkWebhookUrl(u).ok, u).toBe(false);
  expect(checkWebhookUrl("https://discord.com/api/webhooks/1/abc").ok).toBe(true);
  expect(checkWebhookUrl("http://localhost:4014/x", true).ok).toBe(true); // 測試模式才允許

  const u = (s: string) => new URL(s);
  expect(kindUrlError("discord", u("https://discord.com/api/webhooks/1/abc"))).toBeNull();
  expect(kindUrlError("discord", u("https://discordapp.com/api/webhooks/1/abc"))).toBeNull();
  expect(kindUrlError("discord", u("https://discord.com.evil.com/api/webhooks/1"))).not.toBeNull();
  expect(kindUrlError("discord", u("https://example.com/api/webhooks/1"))).not.toBeNull();
  expect(kindUrlError("discord", u("https://discord.com/other"))).not.toBeNull();
  expect(kindUrlError("slack", u("https://hooks.slack.com/services/T/B/x"))).toBeNull();
  expect(kindUrlError("slack", u("https://hooks.slack.com.evil.com/services/T"))).not.toBeNull();
  expect(kindUrlError("generic", u("https://example.com/anything"))).toBeNull();
});

test.describe("通知管道 API", () => {
  test("新增、列表（不回傳網址與金鑰）、刪除；別人的管道不能動", async () => {
    const a = await loginCookie((await createUser()).email);
    const b = await loginCookie((await createUser()).email);
    const secret = `${uid()}`;
    const r = await add(a, { kind: "discord", name: "我的 Discord", url: `${HOOK}/api/webhooks/${secret}` });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: "discord", name: "我的 Discord", host: "localhost", enabled: true });
    expect(JSON.stringify(r.body)).not.toContain(secret);
    const list = await api("GET", "/api/account/channels", { cookie: a });
    expect(JSON.stringify(list.body)).not.toContain(secret);
    expect(list.body.channels).toHaveLength(1);
    expect((await api("GET", "/api/account/channels", { cookie: b })).body.channels).toHaveLength(0);

    const id = r.body.id as string;
    expect((await api("DELETE", `/api/account/channels/${id}`, { cookie: b })).status).toBe(404);
    expect((await api("POST", `/api/account/channels/${id}/test`, { cookie: b })).status).toBe(404);
    expect((await api("DELETE", `/api/account/channels/${id}`, { cookie: a })).status).toBe(200);
    expect(await db.notifyChannel.count({ where: { id } })).toBe(0);
    expect((await api("GET", "/api/account/channels")).status).toBe(401);
  });

  test("輸入檢查：種類與網域、LINE 欄位、數量上限", async () => {
    const c = await loginCookie((await createUser()).email);
    expect((await add(c, { kind: "generic", name: "x", url: "" })).status).toBe(400);
    expect((await add(c, { kind: "generic", name: "", url: `${HOOK}/x` })).status).toBe(400);
    expect((await add(c, { kind: "line", name: "x", token: "short", target: "U" + "a".repeat(32) })).status).toBe(400);
    expect((await add(c, { kind: "line", name: "x", token: "t".repeat(40), target: "bad" })).status).toBe(400);
    expect((await add(c, { kind: "ssh", name: "x", url: `${HOOK}/x` })).status).toBe(400);
    expect((await add(c, { kind: "generic", name: "x", url: `${HOOK}/x`, extra: 1 })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await add(c, { kind: "generic", name: `n${i}`, url: `${HOOK}/ok/${uid()}` })).status).toBe(200);
    expect((await add(c, { kind: "generic", name: "第六個", url: `${HOOK}/ok/${uid()}` })).status).toBe(403);
  });
});

test.describe("轉發站內通知", () => {
  async function pair() {
    const [owner, member] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "小明" })]);
    const p = await db.project.create({ data: { name: "轉發專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: member.id, role: "editor" }] } } });
    const t = await db.task.create({ data: { projectId: p.id, title: "要轉發的任務" } });
    return { owner, member, P: p.id, T: t.id, o: await loginCookie(owner.email), m: await loginCookie(member.email) };
  }

  test("被指派 → Discord／Slack／LINE／自訂 Webhook 都收到，格式正確；沒設定的人不受影響", async () => {
    const s = await pair();
    const key = uid();
    const mk = async (body: object) => (await add(s.m, body)).body.id as string;
    await mk({ kind: "discord", name: "d", url: `${HOOK}/api/webhooks/${key}` });
    await mk({ kind: "slack", name: "s", url: `${HOOK}/services/${key}` });
    await mk({ kind: "generic", name: "g", url: `${HOOK}/generic/${key}`, token: "bearer-secret" });
    await mk({ kind: "line", name: "l", token: `line-token-${key}-xxxxxxxxxx`, target: "U" + "ab12".repeat(8) });

    const r = await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.o, body: { assigneeId: s.member.id } });
    expect(r.status).toBe(200);

    const [d] = await waitHits(`/api/webhooks/${key}`, 1);
    expect(d.body.content).toContain("老闆 把任務「要轉發的任務」指派給你");
    expect(d.body.content).toContain(`/projects/${s.P}/tasks/${s.T}`);
    expect(d.body.allowed_mentions).toEqual({ parse: [] });
    const [sl] = await waitHits(`/services/${key}`, 1);
    expect(sl.body.text).toContain("要轉發的任務");
    const [g] = await waitHits(`/generic/${key}`, 1);
    expect(g.authorization).toBe("Bearer bearer-secret");
    expect(g.body).toMatchObject({ type: "assigned", actor: "老闆" });
    expect(g.body.link).toContain(`/projects/${s.P}/tasks/${s.T}`);
    const line = (await waitHits("/line/push", 1)).find((h) => h.authorization === `Bearer line-token-${key}-xxxxxxxxxx`)!;
    expect(line.body.to).toBe("U" + "ab12".repeat(8));
    expect(line.body.messages[0]).toMatchObject({ type: "text" });
    expect(line.body.messages[0].text).toContain("要轉發的任務");

    // 老闆沒設定任何管道，也不會收到別人的通知
    expect(hits(`/api/webhooks/${key}`)).toHaveLength(1);
  });

  test("測試按鈕：成功／失敗會回報；失敗累計後自動停用；測試成功再啟用", async () => {
    const s = await pair();
    const ok = (await add(s.m, { kind: "generic", name: "好的", url: `${HOOK}/ok/${uid()}` })).body.id;
    const failKey = uid();
    const fail = (await add(s.m, { kind: "generic", name: "壞的", url: `${HOOK}/fail/${failKey}` })).body.id;

    expect((await api("POST", `/api/account/channels/${ok}/test`, { cookie: s.m })).body).toEqual({ ok: true, error: null });
    const bad = await api("POST", `/api/account/channels/${fail}/test`, { cookie: s.m });
    expect(bad.body).toEqual({ ok: false, error: "對方回應 HTTP 500" });
    expect(JSON.stringify(bad.body)).not.toContain(failKey);
    expect(await db.notifyChannel.findUniqueOrThrow({ where: { id: fail } })).toMatchObject({ enabled: true, failCount: 1, lastError: "對方回應 HTTP 500" });

    // 連續失敗到上限 → 自動停用，之後不再轉發
    await db.notifyChannel.update({ where: { id: fail }, data: { failCount: 9 } });
    await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.o, body: { assigneeId: s.member.id } });
    await expect.poll(async () => (await db.notifyChannel.findUniqueOrThrow({ where: { id: fail } })).enabled).toBe(false);
    // 被停用的管道，測試成功後會重新啟用
    await db.notifyChannel.update({ where: { id: ok }, data: { enabled: false, failCount: 10, lastError: "x" } });
    expect((await api("POST", `/api/account/channels/${ok}/test`, { cookie: s.m })).body.ok).toBe(true);
    expect(await db.notifyChannel.findUniqueOrThrow({ where: { id: ok } })).toMatchObject({ enabled: true, failCount: 0, lastError: null });
    const n = hits(`/fail/${failKey}`).length;
    await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.o, body: { priority: "high" } });
    await sleep(500);
    expect(hits(`/fail/${failKey}`).length).toBe(n);
  });

  test("轉址不會被跟隨（擋住用轉址繞過檢查）", async () => {
    const s = await pair();
    const id = (await add(s.m, { kind: "generic", name: "r", url: `${HOOK}/redirect/${uid()}` })).body.id;
    const r = await api("POST", `/api/account/channels/${id}/test`, { cookie: s.m });
    expect(r.body).toEqual({ ok: false, error: "對方回應 HTTP 302" });
    expect(hits("/api/webhooks/redirected")).toHaveLength(0);
  });
});

test("瀏覽器：設定頁新增管道、傳測試訊息、刪除", async ({ page }) => {
  const u = await createUser({ name: "設定者" });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "外部通知" });
  await section.getByLabel("名稱").fill("我的頻道");
  await section.getByLabel("Webhook 網址").fill("ftp://example.com/x");
  await section.getByRole("button", { name: "新增" }).click();
  await expect(section.getByRole("alert")).toContainText("網址必須是 http 或 https");

  const key = uid();
  await section.getByLabel("Webhook 網址").fill(`${HOOK}/api/webhooks/${key}`);
  await section.getByRole("button", { name: "新增" }).click();
  const row = section.getByTestId("channels").getByRole("listitem");
  await expect(row).toContainText("我的頻道");
  await expect(row).toContainText("localhost");
  await expect(section).not.toContainText(key); // 網址金鑰不會顯示

  await section.getByRole("button", { name: "傳測試訊息到「我的頻道」" }).click();
  await expect(section.getByRole("status")).toContainText("已傳送");
  expect((await waitHits(`/api/webhooks/${key}`, 1))[0].body.content).toContain("這是一則測試通知");

  page.on("dialog", (d) => d.accept());
  await section.getByRole("button", { name: "刪除「我的頻道」" }).click();
  await expect(section.getByTestId("channels")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "外部通知" }).getByTestId("channels")).toHaveCount(0);
});
