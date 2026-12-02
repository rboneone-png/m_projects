import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";
import { highlightParts, snippet } from "../src/lib/snippet";

test("片段與標示：前後截斷、不分大小寫、特殊字元原樣處理", () => {
  expect(snippet("a".repeat(100) + "NEEDLE" + "b".repeat(100), "needle")).toBe("…" + "a".repeat(40) + "NEEDLE" + "b".repeat(40) + "…");
  expect(snippet("短文字 hello", "hello")).toBe("短文字 hello");
  expect(snippet("沒有命中的很長很長", "xyz", 3)).toBe("沒有命中的很");
  expect(highlightParts("Foo bar foo", "foo")).toEqual([["Foo", true], [" bar ", false], ["foo", true]]);
  expect(highlightParts("<b>x</b>", "<b>")).toEqual([["<b>", true], ["x</b>", false]]); // 只是字串，不會被當成 HTML
  expect(highlightParts("100% 完成", "%")).toEqual([["100", false], ["%", true], [" 完成", false]]);
});

async function setup() {
  const [me, other] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" })]);
  const mine = await db.project.create({ data: { name: "我的專案", members: { create: [{ userId: me.id, role: "viewer" }] } } });
  const secret = await db.project.create({ data: { name: "機密專案", members: { create: [{ userId: other.id, role: "owner" }] } } });
  return { me, mineId: mine.id, secretId: secret.id, cookie: await loginCookie(me.email) };
}
const mk = (projectId: string, title: string, extra: object = {}) => db.task.create({ data: { projectId, title, ...extra } });

test("搜尋：標題、描述、留言、檢查清單都找得到；只搜自己的專案；每個任務只出現一次", async ({ page }) => {
  const s = await setup();
  const key = `Zq${Date.now()}`;
  await mk(s.mineId, `標題含 ${key}`);
  await mk(s.mineId, "描述任務", { description: `很長的描述\n裡面有 ${key} 這個字` });
  const c = await mk(s.mineId, "留言任務");
  await db.comment.create({ data: { taskId: c.id, body: `請看 @[小明](mention:x) ${key.toLowerCase()}` } });
  const l = await mk(s.mineId, "清單任務");
  await db.checklistItem.create({ data: { taskId: l.id, text: `清單項目 ${key}`, position: 0 } });
  const both = await mk(s.mineId, `全中 ${key}`, { description: key });
  await db.comment.create({ data: { taskId: both.id, body: key } });
  await mk(s.secretId, `機密 ${key}`);

  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);
  await page.goto("/");
  await page.getByRole("link", { name: "搜尋" }).click();
  await page.waitForURL("**/search");
  await page.getByLabel("搜尋關鍵字").fill(key);
  await page.getByLabel("搜尋關鍵字").press("Enter");
  await page.waitForURL(/q=/);

  const items = page.getByTestId("results").getByRole("listitem");
  await expect(items).toHaveCount(5);
  await expect(page.getByTestId("result-count")).toContainText("5 個任務");
  await expect(page.getByText("機密")).toHaveCount(0);
  await expect(items.filter({ hasText: "標題含" })).toContainText("我的專案");
  await expect(items.filter({ hasText: "描述任務" })).toContainText("描述");
  await expect(items.filter({ hasText: "描述任務" }).locator("mark")).toHaveText(key);
  await expect(items.filter({ hasText: "留言任務" })).toContainText("請看 @小明");
  await expect(items.filter({ hasText: "清單任務" })).toContainText("清單項目");
  await expect(items.filter({ hasText: "全中" })).toHaveCount(1);

  await items.filter({ hasText: "清單任務" }).getByRole("link", { name: "清單任務" }).click();
  await page.waitForURL(`**/projects/${s.mineId}/tasks/${l.id}`);
});

test("搜尋：沒有結果、空白關鍵字、%／_ 不當萬用字元、HTML 不會被執行、未登入導向登入", async ({ page }) => {
  const s = await setup();
  await mk(s.mineId, "一般任務");
  await mk(s.mineId, "100% 完成");
  await mk(s.mineId, "<img src=x onerror=window.xssflag=1>");
  await page.context().addCookies([{ name: "session", value: s.cookie.split("=")[1], url: APP }]);

  await page.goto("/search?q=%E4%B8%8D%E5%AD%98%E5%9C%A8%E7%9A%84%E5%AD%97");
  await expect(page.getByTestId("result-count")).toHaveText("找不到「不存在的字」");
  await page.goto("/search?q=%20%20");
  await expect(page.getByTestId("result-count")).toHaveCount(0);
  await expect(page.getByTestId("results").getByRole("listitem")).toHaveCount(0);

  await page.goto("/search?q=%25"); // %
  await expect(page.getByTestId("results").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByTestId("results")).toContainText("100% 完成");
  await page.goto("/search?q=_");
  await expect(page.getByTestId("result-count")).toHaveText("找不到「_」");

  await page.goto("/search?q=" + encodeURIComponent("<img src=x"));
  await expect(page.getByTestId("results").getByRole("listitem")).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { xssflag?: number }).xssflag)).toBeUndefined();

  const r = await fetch(`${APP}/search?q=x`, { redirect: "manual" });
  expect(r.status).toBe(307);
  expect(r.headers.get("location")).toContain("/login");
});
