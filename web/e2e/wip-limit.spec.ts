import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

async function setup() {
  const [owner, editor] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "編輯" })]);
  const p = await db.project.create({ data: { name: "WIP專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });
  for (const title of ["a", "b", "c"]) await db.task.create({ data: { projectId: p.id, title, status: "in_progress" } });
  return { P: p.id, owner, o: await loginCookie(owner.email), e: await loginCookie(editor.email) };
}
const patch = (cookie: string, P: string, body: object) => api("PATCH", `/api/projects/${P}`, { cookie, body });

test("API：設定與取消上限；驗證與權限", async () => {
  const s = await setup();
  expect((await patch(s.o, s.P, { wipLimit: 2 })).body.wipLimit).toBe(2);
  expect((await db.project.findUniqueOrThrow({ where: { id: s.P } })).wipLimit).toBe(2);
  expect((await patch(s.o, s.P, { wipLimit: null })).body.wipLimit).toBeNull();
  for (const bad of [0, -1, 1.5, 1000, "3"]) expect((await patch(s.o, s.P, { wipLimit: bad })).status, String(bad)).toBe(400);
  expect((await patch(s.e, s.P, { wipLimit: 2 })).status).toBe(403);
});

test("瀏覽器：超過上限標題變紅；專案設定可以改", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("wip")).toHaveCount(0); // 沒設定上限就沒有

  await page.goto(`/projects/${s.P}/settings`);
  await page.getByRole("spinbutton", { name: "進行中上限" }).fill("2");
  await page.getByRole("button", { name: "套用上限" }).click();
  await expect(page.getByText("進行中上限設為 2")).toBeVisible();

  await page.goto(`/projects/${s.P}`);
  await expect(page.getByTestId("wip")).toHaveText(/3\/2/);
  await expect(page.getByTestId("wip")).toHaveAttribute("data-over", "true");

  await db.project.update({ where: { id: s.P }, data: { wipLimit: 3 } });
  await page.reload();
  await expect(page.getByTestId("wip")).toHaveAttribute("data-over", "false");
});
