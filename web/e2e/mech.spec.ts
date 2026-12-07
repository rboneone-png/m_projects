import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { light, remainText, unmet, nextStage, missingSigners } from "../src/lib/mech/gate";

test("關卡純函式：燈號、剩餘天數、缺少的簽核與必要項目", () => {
  expect(light("2026-01-10", "進行中", "2026-01-13")).toBe("red");
  expect(light("2026-01-15", "進行中", "2026-01-13")).toBe("yellow");
  expect(light("2026-02-15", "進行中", "2026-01-13")).toBe("green");
  expect(light("2026-01-10", "已完成", "2026-01-13")).toBe("");
  expect(light("", "進行中", "2026-01-13")).toBe("");
  expect(remainText("2026-01-10", "進行中", "2026-01-13")).toBe("逾期 3 天");
  expect(remainText("2026-01-13", "進行中", "2026-01-13")).toBe("今天到期");

  const stages = [{ idx: 0, code: "G1", name: "a", signers: ["研發"] }, { idx: 1, code: "G2", name: "b", signers: [] }, { idx: 2, code: "G3", name: "c", signers: ["品保"] }];
  const checks = [
    { stage: 0, req: true, done: false, text: "必要", dept: "" },
    { stage: 0, req: false, done: false, text: "建議", dept: "" },
    { stage: 2, req: true, done: true, text: "完成的", dept: "" },
  ];
  expect(nextStage(checks, stages, 0)).toBe(2); // 第 2 關沒有項目，略過
  expect(nextStage(checks, stages, 2)).toBe(-1);
  expect(missingSigners({}, stages, 0)).toEqual(["研發"]);
  const u = unmet(checks, { "0": { by: { 研發: "王" }, date: "", note: "" } }, stages, 0, 2);
  expect(u.list.map((x) => x.text)).toEqual(["必要"]);
  expect(u.rec).toBe(1);
});

async function setup() {
  const u = await createUser({ name: "機構PM" });
  return { u, cookie: await loginCookie(u.email) };
}
const mk = (cookie: string, body: object) => api("POST", "/api/mech/projects", { cookie, body });

test("API：建立專案依等級產生檢核項目；編號重複 409；輸入驗證；未登入 401", async () => {
  const s = await setup();
  expect((await api("POST", "/api/mech/projects", { body: { name: "x", due: "2027-01-01" } })).status).toBe(401);
  const r = await mk(s.cookie, { name: "電源開關 A", grade: "A", pm: "小王", due: "2027-01-01" });
  expect(r.status).toBe(201);
  expect(r.body.code).toMatch(/^P\d{4}-\d{3}$/);
  const p = await db.mechProject.findUniqueOrThrow({ where: { id: r.body.id }, include: { checks: true } });
  expect(p.stage).toBe(0);
  const a = p.checks.length;
  expect(a).toBeGreaterThan(100);
  const b = await db.mechProject.findUniqueOrThrow({ where: { id: (await mk(s.cookie, { name: "B 案", grade: "B", due: "2027-01-01" })).body.id }, include: { checks: true } });
  expect(b.checks.length).toBeLessThan(a); // A 級項目比 B 級多
  expect((await mk(s.cookie, { name: "重複", code: r.body.code })).status).toBe(409);
  for (const bad of [{ name: "" }, { name: "x", grade: "Z" }, { name: "x", due: "明天" }, { name: "x", extra: 1 }]) expect((await mk(s.cookie, bad)).status, JSON.stringify(bad)).toBe(400);
});

test("API：關卡管控——必要項目與簽核沒完成不能前進；強制放行要寫原因；退回不檢查；勾選要有證據", async () => {
  const s = await setup();
  const id = (await mk(s.cookie, { name: "關卡案", grade: "B", due: "2027-01-01" })).body.id as string;
  const move = (body: object) => api("POST", `/api/mech/projects/${id}/move`, { cookie: s.cookie, body });

  const blocked = await move({ target: 1 });
  expect(blocked.status).toBe(409);
  expect(blocked.body.unmet.list.length).toBeGreaterThan(0);
  expect(blocked.body.unmet.list.some((x: { tag: string }) => x.tag === "簽核")).toBe(true);
  expect((await move({ target: 1, force: true })).status).toBe(400); // 沒寫原因
  expect((await move({ target: 99 })).status).toBe(400);

  // 勾選要先有證據
  const check = await db.mechCheck.findFirstOrThrow({ where: { projectId: id, stage: 0, req: true } });
  const put = (body: object) => api("PATCH", `/api/mech/projects/${id}/checks/${check.id}`, { cookie: s.cookie, body });
  expect((await put({ done: true })).status).toBe(400);
  expect((await put({ ev: "報告 R-001", done: true })).status).toBe(200);
  expect((await db.mechCheck.findUniqueOrThrow({ where: { id: check.id } })).done).toBe(true);

  // 把第 0 關的必要項目全部完成並簽核 → 可前進
  await db.mechCheck.updateMany({ where: { projectId: id, stage: 0 }, data: { done: true, ev: "ok" } });
  const stage0 = await db.mechStage.findUniqueOrThrow({ where: { idx: 0 } });
  const by = Object.fromEntries((JSON.parse(stage0.signers) as string[]).map((r) => [r, "簽核人"]));
  expect((await api("PUT", `/api/mech/projects/${id}/sign`, { cookie: s.cookie, body: { stage: 0, by, date: "2027-01-02", note: "" } })).status).toBe(200);
  const done = await move({ complete: true });
  expect(done.status).toBe(200);
  expect(done.body.stage).toBeGreaterThan(0);

  // 強制放行（寫明原因）與退回
  const next = done.body.stage as number;
  const forced = await move({ target: next + 1, force: true, reason: "客戶同意先打樣" });
  expect(forced.status).toBe(200);
  expect((await move({ target: 0 })).status).toBe(200);
  const logs = (await db.mechLog.findMany({ where: { projectId: id } })).map((l) => l.text).join("\n");
  expect(logs).toContain("客戶同意先打樣");
  expect(logs).toContain("簽核");
});

test("瀏覽器：看板新增專案、卡片出現在第一關；詳情頁勾選需證據；完成關卡被擋時列出缺項", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto("/mech");
  await expect(page.getByTestId("mech-board").locator("section")).toHaveCount(9);
  await page.getByRole("button", { name: "＋ 新增專案" }).click();
  await page.getByLabel("專案名稱", { exact: true }).fill("瀏覽器專案");
  await page.getByLabel("預計完成日").fill("2027-05-01");
  await page.getByRole("button", { name: "建立", exact: true }).click();
  const card = page.getByTestId("stage-0").getByTestId("mech-card").filter({ hasText: "瀏覽器專案" });
  await expect(card).toBeVisible();
  await expect(card.getByTestId("light")).toBeVisible();

  await card.getByRole("link", { name: "瀏覽器專案" }).click();
  await expect(page.getByTestId("mech-project")).toBeVisible();
  const first = page.getByTestId("check-row").first();
  await first.getByRole("checkbox").click(); // click：被擋時會自己取消勾選，check() 會誤判
  await expect(page.getByText("請先填寫證據，才能勾選完成")).toBeVisible();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await first.getByPlaceholder("證據").fill("報告 R-1");
  await first.getByPlaceholder("證據").blur();
  await first.getByRole("checkbox").check();
  await expect(first.getByRole("checkbox")).toBeChecked();

  await page.getByRole("button", { name: "✅ 完成本關卡" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await page.getByTestId("unmet-list").locator("li").count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "先不移動" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // 強制放行需要原因
  await page.getByRole("button", { name: "✅ 完成本關卡" }).click();
  await expect(page.getByRole("button", { name: "仍要放行" })).toBeDisabled();
  await page.getByLabel("放行原因").fill("測試放行");
  await page.getByRole("button", { name: "仍要放行" }).click();
  await expect(page.getByRole("status")).toContainText("進入下一關");
  await expect(page.getByTestId("mech-log")).toContainText("測試放行");
});
