import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie, openProjectMenu } from "./helpers";

async function setup() {
  const [owner, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({
    data: {
      name: "匯出 專案/測試",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const t = await db.task.create({
    data: { projectId: p.id, title: '=HYPERLINK("http://x")', description: '有逗號, 與 "引號"\n換行', priority: "high", assigneeId: owner.id, dueDate: new Date("2027-03-05T00:00:00Z") },
  });
  await db.task.create({ data: { projectId: p.id, title: "第二個", status: "done" } });
  await db.checklistItem.createMany({ data: [{ taskId: t.id, text: "a", done: true, position: 0 }, { taskId: t.id, text: "b", position: 1 }] });
  await db.comment.create({ data: { taskId: t.id, authorId: owner.id, body: "留言內容" } });
  return { P: p.id, owner, o: await loginCookie(owner.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const get = (path: string, cookie: string) => fetch(APP + path, { headers: { cookie } });

test("匯出 CSV：成員（含檢視者）可下載；公式字元被中和；欄位正確", async () => {
  const s = await setup();
  const r = await get(`/api/projects/${s.P}/export?format=csv`, s.v);
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/csv");
  expect(r.headers.get("content-disposition")).toContain("filename*=UTF-8''");
  const bytes = Buffer.from(await r.arrayBuffer());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM：讓 Excel 正確辨識 UTF-8
  const text = bytes.toString("utf8");
  expect(text.startsWith("\uFEFF標題,狀態,優先級,負責人,截止日,預估工時,標籤,檢查清單,留言數,附件數,建立時間,描述\r\n")).toBe(true);
  expect(text).toContain(`"'=HYPERLINK(""http://x"")",待辦,高,老闆,2027-03-05,,,1/2,1,0,`);
  expect(text).toContain(`"有逗號, 與 ""引號""\n換行"`);
  expect(text).toContain("\r\n第二個,完成,中,,,,,,0,0,");
});

test("匯出 JSON：含留言、檢查清單、成員", async () => {
  const s = await setup();
  const r = await get(`/api/projects/${s.P}/export?format=json`, s.o);
  expect(r.status).toBe(200);
  const j = await r.json();
  expect(j).toMatchObject({ format: "m-projects-export", version: 1, project: { name: "匯出 專案/測試" } });
  expect(j.members.map((m: { role: string }) => m.role).sort()).toEqual(["owner", "viewer"]);
  expect(j.tasks).toHaveLength(2);
  expect(j.tasks[0]).toMatchObject({ assignee: "老闆", dueDate: "2027-03-05", checklist: [{ text: "a", done: true }, { text: "b", done: false }], comments: [{ author: "老闆", body: "留言內容" }] });
});

test("匯出：非成員 404、未登入 401、format 不合法 400", async () => {
  const s = await setup();
  expect((await get(`/api/projects/${s.P}/export`, s.x)).status).toBe(404);
  expect((await fetch(`${APP}/api/projects/${s.P}/export`)).status).toBe(401);
  expect((await get(`/api/projects/${s.P}/export?format=xml`, s.o)).status).toBe(400);
});

test("瀏覽器：專案頁有匯出連結", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await openProjectMenu(page);
  await expect(page.locator("header").getByRole("link", { name: "⬇️ 匯出 CSV" })).toHaveAttribute("href", `/api/projects/${s.P}/export?format=csv`);
  await openProjectMenu(page);
  await expect(page.locator("header").getByRole("link", { name: "💾 備份 JSON" })).toBeVisible();
});
