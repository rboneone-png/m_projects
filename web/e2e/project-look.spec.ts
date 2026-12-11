import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie, openGroups } from "./helpers";

async function setup() {
  const [owner, editor] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "編輯" })]);
  const p = await db.project.create({ data: { name: "顏色專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  return { P: p.id, owner, editor, o: await loginCookie(owner.email), e: await loginCookie(editor.email) };
}

test("API：專案顏色只接受預設 key，只有擁有者能改", async () => {
  const s = await setup();
  const patch = (cookie: string, body: object) => api("PATCH", `/api/projects/${s.P}`, { cookie, body });
  expect((await patch(s.o, { color: "blue" })).body.color).toBe("blue");
  expect((await patch(s.o, { color: null })).body.color).toBeNull();
  expect((await patch(s.o, { color: "#ff0000" })).status).toBe(400);
  expect((await patch(s.e, { color: "red" })).status).toBe(403);
});

test("瀏覽器：設定顏色後首頁卡片有色條", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/settings`);
  await page.getByRole("radio", { name: "顏色綠" }).click();
  await expect(page.getByRole("radio", { name: "顏色綠" })).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await db.project.findUniqueOrThrow({ where: { id: s.P } })).color).toBe("green");
  await page.goto("/");
  await openGroups(page);
  const card = page.getByTestId("project-card").filter({ hasText: "顏色專案" }).locator("a");
  await expect(card).toHaveCSS("border-left-color", "rgb(34, 197, 94)");
});

test("最後上線：登入後的請求會記錄，成員清單顯示", async ({ page }) => {
  const s = await setup();
  expect((await db.user.findUniqueOrThrow({ where: { id: s.editor.id } })).lastSeenAt).toBeNull();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: s.owner.id } })).lastSeenAt).not.toBeNull();
  await page.reload(); // 記錄與同一次畫面同時進行，所以重新載入才看得到
  const seenOf = (name: string) => page.locator("li", { hasText: name }).getByTestId("last-seen");
  await expect(seenOf("老闆")).toHaveText("剛剛在線上");
  await expect(seenOf("編輯")).toHaveText("還沒上線過");
  expect((await db.user.findUniqueOrThrow({ where: { id: s.owner.id } })).lastSeenAt).not.toBeNull();
});

test("首頁專案超過 5 個時有篩選框，輸入文字即時過濾", async ({ page }) => {
  const u = await createUser({ name: "多專案" });
  const names = ["甲專案", "乙專案", "丙專案", "丁專案", "戊專案", "己專案"];
  for (const name of names) await db.project.create({ data: { name, members: { create: { userId: u.id, role: "owner" } } } });
  await page.context().addCookies([{ name: "session", value: (await loginCookie(u.email)).split("=")[1], url: APP }]);
  await page.goto("/");
  await expect(page.getByTestId("project-card")).toHaveCount(6);
  await page.getByLabel("篩選專案").fill("丙");
  await expect(page.locator('[data-testid="project-card"]:visible')).toHaveCount(1);
  await page.getByLabel("篩選專案").fill("");
  await expect(page.locator('[data-testid="industry-group"][open]')).toHaveCount(0); // 清空後群組回到收合
  await openGroups(page);
  await expect(page.locator('[data-testid="project-card"]:visible')).toHaveCount(6);
});
