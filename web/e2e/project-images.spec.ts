import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const rnd = () => Math.random().toString(36).slice(2, 7);

test("專案圖片區：上傳、顯示、複製按鈕、刪除；檢視者只能看；非成員 404", async ({ page, context }) => {
  const r = rnd();
  const [owner, viewer, out] = await Promise.all([createUser({ name: `主${r}` }), createUser({ name: `視${r}` }), createUser({ name: `外${r}` })]);
  const co = await loginCookie(owner.email);
  const created = await api("POST", "/api/projects", { cookie: co, body: { name: `圖區${r}` } });
  const pid = created.body.id as string;
  await db.projectMember.create({ data: { projectId: pid, userId: viewer.id, role: "viewer" } });
  const [cv, cx] = [await loginCookie(viewer.email), await loginCookie(out.email)];
  const up = (c: string, data: Buffer, name = "a.png") => {
    const fd = new FormData();
    fd.append("file", new Blob([new Uint8Array(data)], { type: "image/png" }), name);
    return fetch(`${APP}/api/projects/${pid}/images`, { method: "POST", headers: { cookie: c }, body: fd });
  };
  expect((await up(cv, PNG)).status).toBe(403); // 檢視者不能上傳
  expect((await up(cx, PNG)).status).toBe(404);
  expect((await up(co, Buffer.from("<script>x</script>"))).status).toBe(400); // 內容不是圖片
  const ok = await up(co, PNG);
  expect(ok.status).toBe(201);
  const imgId = (await ok.json()).id as string;
  const get = (c: string) => fetch(`${APP}/api/projects/${pid}/images/${imgId}`, { headers: { cookie: c } });
  expect((await get(cv)).status).toBe(200);
  expect((await get(cx)).status).toBe(404);
  expect((await fetch(`${APP}/api/projects/${pid}/images/${imgId}`, { method: "DELETE", headers: { cookie: cv } })).status).toBe(403);

  // 畫面：圖片區在成員區塊右側（同一列）
  await context.addCookies([{ name: "session", value: co.split("=")[1], url: APP }]);
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto(`/projects/${pid}`);
  const box = page.getByTestId("project-images");
  await expect(box.locator("img")).toHaveCount(1);
  await expect(box.getByRole("button", { name: /複製圖片/ })).toBeVisible();
  await expect(box.getByRole("group", { name: "貼上圖片" })).toBeVisible();
  const members = await page.getByRole("heading", { name: "成員" }).boundingBox();
  const imgs = await box.boundingBox();
  expect(imgs!.x).toBeGreaterThan(members!.x + 200);
  expect(Math.abs(imgs!.y - (members!.y - 16))).toBeLessThan(40);

  // 檢視者看不到上傳區與刪除
  await context.clearCookies();
  await context.addCookies([{ name: "session", value: cv.split("=")[1], url: APP }]);
  await page.goto(`/projects/${pid}`);
  await expect(page.getByTestId("project-images").locator("img")).toHaveCount(1);
  await expect(page.getByRole("group", { name: "貼上圖片" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /刪除圖片/ })).toHaveCount(0);

  // 擁有者刪除
  await context.clearCookies();
  await context.addCookies([{ name: "session", value: co.split("=")[1], url: APP }]);
  await page.goto(`/projects/${pid}`);
  await page.getByRole("button", { name: /刪除圖片/ }).click();
  await expect(page.getByTestId("project-images").locator("img")).toHaveCount(0);
});
