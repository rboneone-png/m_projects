import { expect, test } from "@playwright/test";
import { api, createUser, db, loginCookie } from "./helpers";
import { parseLegacy } from "../src/lib/mech/legacy";

const R = Math.random().toString(36).slice(2, 8);
const backup = (code: string) => ({
  v: 2, tplV: 1, people: { [`人${R}`]: "研發" },
  projects: [{
    id: code, name: `舊案${R}`, grade: "B", stage: 2, pm: `人${R}`, owner: "", start: "2026/1/5", due: "2026-09-30", status: "等待外部", note: "備註",
    sign: { "1": { by: { 研發: "小王" }, date: "2026-02-01", note: "ok" } },
    checks: [
      { tid: "t1", stage: 0, grp: "客戶", text: `項目甲${R}`, dept: "研發", req: true, ev: "報告-1", done: true },
      { stage: 2, grp: "自訂", text: `自訂乙${R}`, dept: "", req: false, ev: "", done: false },
    ],
    log: [{ d: "2026-01-06", t: "舊紀錄" }],
  }],
  changes: [
    { no: `CR-L${R}`, pid: code, date: "2026-03-01", by: "甲", ctype: "設計", content: "改孔", reason: "干涉", days: 3, cost: 100, remold: "否", status: "已核准", approver: "主管", adate: "2026-03-02", ck: [true, false, true] },
    { no: `CR-M${R}`, pid: "不存在", content: "孤兒" },
  ],
});

test("純函式：舊版 6 階段對應、壞資料處理", () => {
  expect(parseLegacy({}, 9).errors[0]).toContain("備份");
  const r = parseLegacy({ projects: [{ id: "A", name: "x", stage: 5 }, { id: "A", name: "y" }, { name: "" }, { id: "B", name: "z", stage: 99, status: "亂", grade: "Q" }] }, 9);
  expect(r.projects.map((p) => [p.code, p.stage, p.status, p.grade])).toEqual([["A", 7, "進行中", "B"], ["B", 7, "進行中", "B"]]);
  expect(r.errors).toHaveLength(2);
});

test("匯入原看板備份：逐項還原、略過已存在、變更單綁專案", async () => {
  const u = await createUser({ name: "匯入者" });
  const cookie = await loginCookie(u.email);
  const code = `L-${R}`;
  expect((await api("POST", "/api/mech/import-legacy", { body: { data: backup(code) } })).status).toBe(401);
  const dry = await api("POST", "/api/mech/import-legacy", { cookie, body: { data: backup(code), dryRun: true } });
  expect(dry.body).toMatchObject({ projects: 1, changes: 1, skipped: 0, dryRun: true });
  expect(await db.mechProject.count({ where: { code } })).toBe(0);
  const go = await api("POST", "/api/mech/import-legacy", { cookie, body: { data: backup(code) } });
  expect(go.body).toMatchObject({ projects: 1, changes: 1 });
  expect(go.body.errors.join()).toContain("不存在");
  const p = await db.mechProject.findUnique({ where: { code }, include: { checks: true, logs: true, changes: true } });
  expect(p).toMatchObject({ stage: 2, status: "等待外部", start: "2026-01-05", due: "2026-09-30" });
  expect(JSON.parse(p!.sign)["1"].by).toEqual({ 研發: "小王" });
  expect(p!.checks.map((c) => [c.text, c.done, c.ev, c.req])).toEqual(expect.arrayContaining([[`項目甲${R}`, true, "報告-1", true], [`自訂乙${R}`, false, "", false]]));
  expect(p!.logs.map((l) => l.text)).toContain("舊紀錄");
  expect(p!.changes[0]).toMatchObject({ no: `CR-L${R}`, days: 3, status: "已核准" });
  expect(JSON.parse(p!.changes[0].ck)).toEqual([true, false, true, false, false, false]);
  expect((await db.mechPerson.findUnique({ where: { name: `人${R}` } }))?.dept).toBe("研發");
  const again = await api("POST", "/api/mech/import-legacy", { cookie, body: { data: backup(code) } });
  expect(again.body).toMatchObject({ projects: 0, changes: 0, skipped: 1 });
  expect(await db.mechProject.count({ where: { code } })).toBe(1);
});

test("匯入舊單機格式（無 tplV）：依模板套檢核，已過關卡視為完成", async () => {
  const u = await createUser({ name: "匯入者" });
  const cookie = await loginCookie(u.email);
  const code = `O-${R}`;
  const r = await api("POST", "/api/mech/import-legacy", { cookie, body: { data: { projects: [{ id: code, name: `單機${R}`, grade: "B", stage: 4, status: "進行中" }] } } });
  expect(r.body.projects).toBe(1);
  const p = await db.mechProject.findUnique({ where: { code }, include: { checks: true } });
  expect(p!.stage).toBe(6); // 舊第 5 階段 → G7
  expect(p!.checks.filter((c) => c.stage < 6).every((c) => c.done)).toBe(true);
  expect(p!.checks.filter((c) => c.stage >= 6).some((c) => c.done)).toBe(false);
});
