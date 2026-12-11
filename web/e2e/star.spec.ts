import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openGroups } from "./helpers";

async function setup() {
  const [me, other, outsider] = await Promise.all([createUser({ name: "我" }), createUser({ name: "別人" }), createUser({ name: "路人" })]);
  const mk = async (name: string, ago: number) => {
    const p = await db.project.create({ data: { name, createdAt: new Date(Date.now() - ago), members: { create: [{ userId: me.id, role: "viewer" }, { userId: other.id, role: "owner" }] } } });
    return p.id;
  };
  const A = await mk("星-新的", 1000);
  const B = await mk("星-中間", 2000);
  const C = await mk("星-舊的", 3000);
  return { me, A, B, C, cm: await loginCookie(me.email), co: await loginCookie(other.email), cx: await loginCookie(outsider.email) };
}

test("API：加／取消星號（檢視者也行）、重複加沒關係；只影響自己；非成員 404", async () => {
  const s = await setup();
  expect((await api("PUT", `/api/projects/${s.C}/star`, { cookie: s.cm })).body).toEqual({ starred: true });
  expect((await api("PUT", `/api/projects/${s.C}/star`, { cookie: s.cm })).status).toBe(200);
  expect(await db.projectStar.count({ where: { projectId: s.C } })).toBe(1);
  expect(await db.projectStar.count({ where: { projectId: s.C, userId: s.me.id } })).toBe(1);
  expect((await api("PUT", `/api/projects/${s.C}/star`, { cookie: s.cx })).status).toBe(404);
  expect((await api("PUT", `/api/projects/${s.C}/star`, { cookie: "" })).status).toBe(401);
  expect((await api("DELETE", `/api/projects/${s.C}/star`, { cookie: s.co })).status).toBe(200); // 別人取消，不影響我的
  expect(await db.projectStar.count({ where: { projectId: s.C } })).toBe(1);
  expect((await api("DELETE", `/api/projects/${s.C}/star`, { cookie: s.cm })).body).toEqual({ starred: false });
  expect(await db.projectStar.count({ where: { projectId: s.C } })).toBe(0);
});

test("瀏覽器：首頁按星號 → 該專案排最前面，重新整理仍在；取消後回到原順序；專案頁可標記", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.cm.split("=")[1], url: APP }]);
  await page.goto("/");
  await openGroups(page);
  const names = () => page.getByTestId("project-card").locator("span.font-medium").allInnerTexts();
  const mine = async () => (await names()).filter((n) => n.startsWith("星-"));
  expect(await mine()).toEqual(["星-新的", "星-中間", "星-舊的"]);
  await page.getByTestId("project-card").filter({ hasText: "星-舊的" }).getByTestId("star").click();
  await expect.poll(mine).toEqual(["星-舊的", "星-新的", "星-中間"]);
  await page.reload();
  await openGroups(page);
  expect(await mine()).toEqual(["星-舊的", "星-新的", "星-中間"]);
  await page.getByTestId("project-card").filter({ hasText: "星-舊的" }).getByTestId("star").click();
  await expect.poll(mine).toEqual(["星-新的", "星-中間", "星-舊的"]);

  await page.goto(`/projects/${s.B}`);
  await page.getByTestId("star").click();
  await expect.poll(() => db.projectStar.count({ where: { userId: s.me.id, projectId: s.B } })).toBe(1);
  await page.goto("/");
  await openGroups(page);
  expect((await mine())[0]).toBe("星-中間");
});
