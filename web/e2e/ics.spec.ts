import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { buildIcs, foldLine, icsEscape } from "../src/lib/ics";
import { parseDateOnly } from "../src/lib/dates";

test("ICS 純函式：跳脫、折行不切斷中文、全天事件結束日隔天", () => {
  expect(icsEscape("a,b;c\\d\ne")).toBe("a\\,b\;c\\\\d\\ne");
  const folded = foldLine("SUMMARY:" + "任務".repeat(40));
  for (const l of folded.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
  expect(folded.split("\r\n").map((l, i) => (i ? l.slice(1) : l)).join("")).toBe("SUMMARY:" + "任務".repeat(40)); // 還原後完全一樣
  const ics = buildIcs("我的", [{ uid: "x@y", date: "2027-12-31", summary: "年底, 收尾", description: "第一行\n第二行", url: "https://a/b" }], new Date("2027-01-02T03:04:05.678Z"));
  expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
  expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
  for (const line of ["UID:x@y", "DTSTAMP:20270102T030405Z", "DTSTART;VALUE=DATE:20271231", "DTEND;VALUE=DATE:20280101", "SUMMARY:年底\\, 收尾", "DESCRIPTION:第一行\\n第二行", "URL:https://a/b"]) expect(ics).toContain(line + "\r\n");
  expect(buildIcs("空", []).match(/VEVENT/g)).toBeNull();
});

async function setup() {
  const [me, other] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" })]);
  const p = await db.project.create({ data: { name: "訂閱專案", members: { create: [{ userId: me.id, role: "editor" }, { userId: other.id, role: "editor" }] } } });
  const gone = await db.project.create({ data: { name: "已退出的專案", members: { create: [{ userId: other.id, role: "owner" }] } } });
  const due = parseDateOnly("2027-03-05")!;
  const mk = (title: string, extra: object) => db.task.create({ data: { projectId: p.id, title, ...extra } });
  await mk("我的待辦, 有逗號", { assigneeId: me.id, dueDate: due, priority: "high" });
  await mk("我的進行中", { assigneeId: me.id, dueDate: due, status: "in_progress" });
  await mk("已完成不列", { assigneeId: me.id, dueDate: due, status: "done" });
  await mk("沒截止日不列", { assigneeId: me.id });
  await mk("別人的不列", { assigneeId: other.id, dueDate: due });
  await db.task.create({ data: { projectId: gone.id, title: "已不在專案裡的", assigneeId: me.id, dueDate: due } });
  return { me, cookie: await loginCookie(me.email), other: await loginCookie(other.email) };
}

test("訂閱網址：開啟／重新產生／關閉；只有本人；網址不需登入就能讀；內容只含我負責、未完成、有截止日", async () => {
  const s = await setup();
  expect((await api("GET", "/api/account/calendar", { cookie: s.cookie })).body).toEqual({ path: null });
  expect((await api("GET", "/api/account/calendar")).status).toBe(401);
  expect((await api("POST", "/api/account/calendar")).status).toBe(401);

  const first = (await api("POST", "/api/account/calendar", { cookie: s.cookie })).body.path as string;
  expect(first).toMatch(/^\/api\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
  expect((await api("GET", "/api/account/calendar", { cookie: s.cookie })).body.path).toBe(first);
  expect((await api("GET", "/api/account/calendar", { cookie: s.other })).body.path).toBeNull(); // 別人看不到我的網址

  const r = await fetch(APP + first); // 沒帶任何 cookie
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/calendar");
  const text = await r.text();
  expect(text).toContain("BEGIN:VCALENDAR");
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(text).toContain("SUMMARY:我的待辦\\, 有逗號（訂閱專案）");
  expect(text).toContain("SUMMARY:我的進行中（訂閱專案）");
  expect(text).toContain("DTSTART;VALUE=DATE:20270305");
  expect(text).toContain("優先級：高");
  for (const hidden of ["已完成不列", "沒截止日不列", "別人的不列", "已不在專案裡的"]) expect(text).not.toContain(hidden);
  expect((await fetch(APP + first.replace(".ics", ""))).status).toBe(200); // 沒有 .ics 結尾也行

  const second = (await api("POST", "/api/account/calendar", { cookie: s.cookie })).body.path as string;
  expect(second).not.toBe(first);
  expect((await fetch(APP + first)).status).toBe(404); // 舊網址立刻失效
  expect((await fetch(APP + second)).status).toBe(200);

  expect((await api("DELETE", "/api/account/calendar", { cookie: s.cookie })).body).toEqual({ path: null });
  expect((await fetch(APP + second)).status).toBe(404);
});

test("訂閱網址：亂猜的代碼一律 404（含空值、太短、特殊字元）", async () => {
  for (const t of ["abc", "x".repeat(43) + ".ics", "../../etc/passwd", "a".repeat(200)]) expect((await fetch(`${APP}/api/calendar/${encodeURIComponent(t)}`)).status).toBe(404);
  expect((await fetch(`${APP}/api/calendar/`)).status).toBe(404);
});

test("瀏覽器：設定頁開啟訂閱、顯示完整網址、重新產生、關閉", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto("/settings");
  const sec = page.getByRole("region", { name: "行事曆訂閱" });
  await sec.getByRole("button", { name: "開啟行事曆訂閱" }).click();
  const input = sec.getByLabel("行事曆訂閱網址");
  await expect(input).toHaveValue(new RegExp(`^${APP}/api/calendar/[A-Za-z0-9_-]{43}\\.ics$`));
  const first = await input.inputValue();
  expect((await fetch(first)).status).toBe(200);

  page.on("dialog", (d) => d.accept());
  await sec.getByRole("button", { name: "重新產生" }).click();
  await expect(input).not.toHaveValue(first);
  expect((await fetch(first)).status).toBe(404);

  await page.reload(); // 重新整理後仍在
  await expect(page.getByRole("region", { name: "行事曆訂閱" }).getByLabel("行事曆訂閱網址")).toBeVisible();
  await page.getByRole("region", { name: "行事曆訂閱" }).getByRole("button", { name: "關閉訂閱" }).click();
  await expect(page.getByRole("region", { name: "行事曆訂閱" }).getByRole("button", { name: "開啟行事曆訂閱" })).toBeVisible();
});
