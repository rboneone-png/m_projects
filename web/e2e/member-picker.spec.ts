import { expect, test } from "@playwright/test";
import { APP, createUser, db, loginCookie } from "./helpers";

test("專案成員：擁有者用下拉選單加入已註冊的使用者（已在專案的不列出）；編輯者看不到加入表單", async ({ page, context }) => {
  const R = Math.random().toString(36).slice(2, 7);
  const [owner, editor, cand, other] = await Promise.all([
    createUser({ name: "擁有者" }),
    createUser({ name: "編輯者甲" }),
    createUser({ name: `候選${R}` }),
    createUser({ name: `別人${R}` }),
  ]);
  await db.user.update({ where: { id: cand.id }, data: { jobFunction: "機構設計" } });
  const p = await db.project.create({ data: { name: `下拉${R}`, members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }] } } });

  await context.addCookies([{ name: "session", value: (await loginCookie(owner.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  const picker = page.getByLabel("選擇要加入的成員");
  await expect(picker.locator("option", { hasText: cand.email })).toHaveText(`候選${R}（機構設計） · ${cand.email}`);
  await expect(picker.locator("option", { hasText: editor.email })).toHaveCount(0); // 已在專案的不列出
  await expect(picker.locator("option", { hasText: owner.email })).toHaveCount(0);

  // 關鍵字（空白分隔、全部符合）：比對姓名、職能、Email；只剩一位自動選好
  const search = page.getByLabel("搜尋要加入的成員");
  await search.fill(`${R.toLowerCase()} 機構`);
  await expect(picker.locator("option")).toHaveCount(2); // 提示列＋唯一符合者
  await expect(picker).toHaveValue(cand.email);
  await search.fill(`${R} 不存在的詞`);
  await expect(picker.locator("option")).toHaveText(["沒有符合的使用者"]);
  await search.fill(`別人${R}`);
  await expect(picker.locator("option", { hasText: other.email })).toHaveCount(1);
  await search.fill(`候選${R}`);

  await picker.selectOption({ label: `候選${R}（機構設計） · ${cand.email}` });
  await page.getByRole("button", { name: "加入" }).click();
  await expect(page.getByText(cand.email, { exact: true }).first()).toBeVisible();
  expect(await db.projectMember.findUnique({ where: { projectId_userId: { projectId: p.id, userId: cand.id } } })).toMatchObject({ role: "editor" });
  await expect(picker.locator("option", { hasText: cand.email })).toHaveCount(0); // 加入後從選單消失
  await expect(picker.locator("option", { hasText: other.email })).toHaveCount(1);

  // 編輯者不能管理成員，也不該拿到使用者名單
  await context.clearCookies();
  await context.addCookies([{ name: "session", value: (await loginCookie(editor.email)).split("=")[1], url: APP }]);
  await page.goto(`/projects/${p.id}`);
  await expect(page.getByLabel("選擇要加入的成員")).toHaveCount(0);
  expect(await page.content()).not.toContain(other.email);
});
