import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { normalizeDate, parseCsv, parseTaskRows } from "../src/lib/csv";

const members = [{ id: "u1", name: "阿明", email: "ming@example.com" }, { id: "u2", name: "小華", email: "hua@example.com" }];

test("CSV 解析：引號、逗號、換行、雙引號跳脫、CRLF、BOM、空白行", () => {
  expect(parseCsv('﻿a,b,c\r\n1,"x, y","line1\nline2"\r\n\r\n"q""q",,3\n')).toEqual([["a", "b", "c"], ["1", "x, y", "line1\nline2"], ['q"q', "", "3"]]);
  expect(parseCsv("")).toEqual([]);
  expect(parseCsv("a,b")).toEqual([["a", "b"]]);
  expect(parseCsv('a,"b')).toEqual([["a", "b"]]); // 引號沒關也不會壞
});

test("日期格式整理", () => {
  expect(normalizeDate("2027-3-5")).toBe("2027-03-05");
  expect(normalizeDate("2027/03/05")).toBe("2027-03-05");
  expect(normalizeDate("2027-02-30")).toBeNull();
  expect(normalizeDate("明天")).toBeNull();
  expect(normalizeDate("03/05/2027")).toBeNull();
});

test("任務列解析：欄位別名、預設值、錯誤與警告、公式單引號還原", () => {
  const rows = parseCsv(
    [
      "Title,Status,Priority,Assignee,Due,Labels,Description",
      "完整的,進行中,高,阿明,2027/3/5,前端、緊急,說明",
      "只有標題,,,,,,",
      "email 指派,done,low,HUA@example.com,,,",
      "找不到人,,,路人甲,,,",
      ",待辦,,,,,",
      "壞狀態,亂寫,,,,,",
      "壞優先,,超高,,,,",
      "壞日期,,,,明天,,",
      "'=SUM(A1),,,,,,'=cmd",
      "標籤太多,,,,,a;b;c;d;e;f;a,",
    ].join("\n"),
  );
  const r = parseTaskRows(rows, members);
  expect(r.tasks.map((t) => t.title)).toEqual(["完整的", "只有標題", "email 指派", "找不到人", "=SUM(A1)", "標籤太多"]);
  expect(r.tasks[0]).toEqual({ title: "完整的", description: "說明", status: "in_progress", priority: "high", assigneeId: "u1", dueDate: "2027-03-05", labels: ["前端", "緊急"], estimateHours: null });
  expect(r.tasks[1]).toMatchObject({ status: "todo", priority: "medium", assigneeId: null, dueDate: null, labels: [] });
  expect(r.tasks[2]).toMatchObject({ status: "done", priority: "low", assigneeId: "u2" });
  expect(r.tasks[3].assigneeId).toBeNull();
  expect(r.tasks[4].description).toBe("=cmd");
  expect(r.tasks[5].labels).toEqual(["a", "b", "c", "d", "e"]);
  expect(r.errors.map((e) => e.row)).toEqual([6, 7, 8, 9]);
  expect(r.errors[0].message).toBe("標題是空的");
  expect(r.warnings.map((w) => [w.row, w.message])).toEqual([[5, "找不到成員「路人甲」，這筆會不指派"], [11, "標籤超過 5 個，只取前 5 個"]]);
  expect(parseTaskRows(parseCsv("名稱,狀態\nx,完成"), members).tasks[0]).toMatchObject({ title: "x", status: "done" });
  expect(parseTaskRows(parseCsv("狀態\n完成"), members).errors[0].message).toContain("「標題」欄");
  expect(parseTaskRows([], members).errors[0].message).toBe("檔案是空的");
  expect(parseTaskRows(parseCsv("標題\n" + Array.from({ length: 501 }, (_, i) => `t${i}`).join("\n")), members).errors[0].message).toContain("500");
});

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "匯入專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } } });
  await db.label.create({ data: { projectId: p.id, name: "既有", color: "red" } });
  return { P: p.id, owner, editor, o: await loginCookie(owner.email), e: await loginCookie(editor.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const post = (cookie: string, P: string, body: object) => api("POST", `/api/projects/${P}/import`, { cookie, body });

test.describe("匯入 API", () => {
  test("預覽不寫入；匯入建立任務、標籤（自動建立缺少的）、指派、活動紀錄；有問題的列略過", async () => {
    const s = await setup();
    const csv = ["標題,狀態,優先級,負責人,截止日,標籤,描述", "第一筆,進行中,高,阿工,2027-03-05,既有、新標籤,內容", "第二筆,,,,,,", ",待辦,,,,,", "第四筆,完成,低,,2027/4/1,新標籤,"].join("\r\n");

    const dry = await post(s.e, s.P, { csv, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ newLabels: ["新標籤"], tooManyLabels: false });
    expect(dry.body.tasks).toHaveLength(3);
    expect(dry.body.errors).toEqual([{ row: 4, message: "標題是空的" }]);
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(0);
    expect(await db.label.count({ where: { projectId: s.P } })).toBe(1);

    const r = await post(s.e, s.P, { csv });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ created: 3, skipped: 1, newLabels: ["新標籤"] });
    const tasks = await db.task.findMany({ where: { projectId: s.P }, orderBy: { position: "asc" }, include: { labels: { include: { label: true } }, activities: true } });
    expect(tasks.map((t) => t.title)).toEqual(["第一筆", "第二筆", "第四筆"]); // 保持檔案順序
    expect(tasks[0]).toMatchObject({ status: "in_progress", priority: "high", assigneeId: s.editor.id, description: "內容" });
    expect(tasks[0].dueDate?.toISOString().slice(0, 10)).toBe("2027-03-05");
    expect(tasks[0].labels.map((l) => l.label.name).sort()).toEqual(["新標籤", "既有"]);
    expect(tasks[2]).toMatchObject({ status: "done", priority: "low" });
    expect(tasks[0].activities).toMatchObject([{ field: "created", fromValue: "import", actorId: s.editor.id }]);
    const labels = await db.label.findMany({ where: { projectId: s.P } });
    expect(labels.map((l) => l.name).sort()).toEqual(["新標籤", "既有"]); // 「新標籤」只建一次，既有的不重複
    expect(await db.notification.count({ where: { userId: s.editor.id } })).toBe(0); // 匯入不發通知
  });

  test("匯出的檔案可以直接再匯入", async () => {
    const s = await setup();
    await post(s.o, s.P, { csv: "標題,狀態,優先級,負責人,截止日,標籤,描述\n=惡意公式,待辦,中,,2027-01-02,既有,\"多行\n描述, 有逗號\"" });
    const exported = await (await fetch(`${APP}/api/projects/${s.P}/export?format=csv`, { headers: { cookie: s.o } })).text();
    const other = await db.project.create({ data: { name: "另一個", members: { create: { userId: s.owner.id, role: "owner" } } } });
    const r = await post(s.o, other.id, { csv: exported });
    expect(r.body).toMatchObject({ created: 1, skipped: 0 });
    const t = await db.task.findFirstOrThrow({ where: { projectId: other.id } });
    expect(t).toMatchObject({ title: "=惡意公式", description: "多行\n描述, 有逗號" });
  });

  test("權限與輸入檢查：檢視者 403、非成員 404、沒有標題欄、空內容、超大檔案、標籤超過上限", async () => {
    const s = await setup();
    expect((await post(s.v, s.P, { csv: "標題\nx" })).status).toBe(403);
    expect((await post(s.x, s.P, { csv: "標題\nx", dryRun: true })).status).toBe(404);
    expect((await api("POST", `/api/projects/${s.P}/import`, { body: { csv: "標題\nx" } })).status).toBe(401);
    expect((await post(s.o, s.P, { csv: "" })).status).toBe(400);
    expect((await post(s.o, s.P, { csv: "標題\nx", extra: 1 })).status).toBe(400);
    expect((await post(s.o, s.P, { csv: "x".repeat(1_000_001) })).status).toBe(400);
    const noTitle = await post(s.o, s.P, { csv: "狀態\n完成" });
    expect(noTitle.body).toMatchObject({ created: 0, skipped: 1 });
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(0);

    const many = Array.from({ length: 31 }, (_, i) => `t${i},,,,,L${i},`);
    const over = await post(s.o, s.P, { csv: ["標題,狀態,優先級,負責人,截止日,標籤,描述", ...many].join("\n") });
    expect(over.status).toBe(400);
    expect(over.body.error).toContain("標籤會超過上限");
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(0);
  });
});

test("瀏覽器：選檔案 → 預覽（錯誤與警告）→ 匯入 → 看板出現；檢視者進不去", async ({ page, browser }) => {
  const s = await setup();
  const file = path.resolve("e2e/.tmp/import.csv");
  fs.writeFileSync(file, "標題,狀態,負責人,標籤\n登入頁,進行中,阿工,前端\n註冊頁,,路人甲,前端\n,待辦,,\n");

  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await page.goto(`/all/import`);
  await expect(page.getByTestId("import-projects")).toContainText("匯入專案");
  await page.goto(`/all/import?project=${s.P}`);
  await page.getByLabel("CSV 檔案").setInputFiles(file);
  await expect(page.getByTestId("preview-summary")).toContainText("可匯入 2 筆");
  await expect(page.getByTestId("preview-summary")).toContainText("1 筆有問題");
  await expect(page.getByTestId("preview-summary")).toContainText("會新增標籤：前端");
  await expect(page.getByTestId("import-errors")).toContainText("第 4 列：標題是空的");
  await expect(page.getByTestId("import-warnings")).toContainText("找不到成員「路人甲」");
  await expect(page.getByTestId("preview-table").getByRole("row")).toHaveCount(3); // 標題列＋2 筆
  expect(await db.task.count({ where: { projectId: s.P } })).toBe(0); // 預覽不寫入

  await page.getByRole("button", { name: "匯入 2 筆任務" }).click();
  await expect(page.getByRole("status")).toContainText("已匯入 2 筆任務，略過 1 筆");
  await page.getByRole("link", { name: "回到看板" }).click();
  await page.waitForURL(`**/projects/${s.P}`);
  await expect(page.getByTestId("card")).toHaveCount(2);

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const vp = await ctx.newPage();
  await vp.goto(`${APP}/all/import`); // 檢視者：清單裡沒有這個專案
  await expect(vp.getByTestId("import-projects")).not.toContainText("匯入專案");
  expect((await vp.goto(`${APP}/all/import?project=${s.P}`))!.status()).toBe(200);
  await expect(vp.getByLabel("CSV 檔案")).toHaveCount(0);
  expect((await vp.goto(`${APP}/projects/${s.P}/import`))!.status()).toBe(404);
  await ctx.close();
});
