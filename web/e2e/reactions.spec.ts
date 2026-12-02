import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { summarizeReactions } from "../src/lib/reactions";

test("整理回應：依固定順序、計數、我有沒有按、誰按的；沒人按的不列", () => {
  const rows = [
    { emoji: "🎉", userId: "a", name: "甲" },
    { emoji: "👍", userId: "b", name: "乙" },
    { emoji: "👍", userId: "a", name: "甲" },
    { emoji: "不存在", userId: "a", name: "甲" },
  ];
  expect(summarizeReactions(rows, "a")).toEqual([
    { emoji: "👍", count: 2, mine: true, names: ["乙", "甲"] },
    { emoji: "🎉", count: 1, mine: true, names: ["甲"] },
  ]);
  expect(summarizeReactions(rows, "z").map((r) => r.mine)).toEqual([false, false]);
  expect(summarizeReactions([], "a")).toEqual([]);
});

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser({ name: "老闆" }), createUser({ name: "阿工" }), createUser({ name: "Vivi" }), createUser({ name: "路人" })]);
  const p = await db.project.create({ data: { name: "回應專案", members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] } } });
  const t = await db.task.create({ data: { projectId: p.id, title: "有留言的任務" } });
  const c = await db.comment.create({ data: { taskId: t.id, authorId: owner.id, body: "大家覺得如何？" } });
  return { P: p.id, T: t.id, C: c.id, owner, editor, viewer, o: await loginCookie(owner.email), e: await loginCookie(editor.email), v: await loginCookie(viewer.email), x: await loginCookie(outsider.email) };
}
const react = (cookie: string | undefined, C: string, method: "PUT" | "DELETE", body: object) => api(method, `/api/comments/${C}/reactions`, { cookie, body });
const count = (C: string, where: object = {}) => db.commentReaction.count({ where: { commentId: C, ...where } });

test("表情回應 API：成員（含檢視者）可加／取消；重複加不會多一筆；只影響自己；不合法的表情與非成員被擋", async () => {
  const s = await setup();
  expect((await react(s.v, s.C, "PUT", { emoji: "👍" })).status).toBe(200); // 檢視者也能回應
  expect((await react(s.e, s.C, "PUT", { emoji: "👍" })).status).toBe(200);
  expect((await react(s.e, s.C, "PUT", { emoji: "👍" })).status).toBe(200);
  expect(await count(s.C, { emoji: "👍" })).toBe(2);
  expect((await react(s.e, s.C, "PUT", { emoji: "🎉" })).status).toBe(200);
  expect(await count(s.C, { userId: s.editor.id })).toBe(2);

  expect((await react(s.e, s.C, "DELETE", { emoji: "👍" })).status).toBe(200);
  expect(await count(s.C, { emoji: "👍" })).toBe(1); // 檢視者的還在
  expect((await react(s.e, s.C, "DELETE", { emoji: "👍" })).status).toBe(200); // 本來就沒有也行

  for (const bad of [{ emoji: "💩" }, { emoji: "" }, {}, { emoji: "👍", extra: 1 }]) expect((await react(s.e, s.C, "PUT", bad)).status, JSON.stringify(bad)).toBe(400);
  expect((await react(s.x, s.C, "PUT", { emoji: "👍" })).status).toBe(404);
  expect((await react(s.x, s.C, "DELETE", { emoji: "👍" })).status).toBe(404);
  expect((await react(undefined, s.C, "PUT", { emoji: "👍" })).status).toBe(401);
  expect((await react(s.e, "不存在", "PUT", { emoji: "👍" })).status).toBe(404);
});

test("刪除留言或任務：回應一併移除", async () => {
  const s = await setup();
  await react(s.e, s.C, "PUT", { emoji: "❤️" });
  await api("DELETE", `/api/comments/${s.C}`, { cookie: s.o });
  expect(await count(s.C)).toBe(0);
});

test("瀏覽器：用「☺ +」加表情、點已有的表情切換、顯示人數與誰按的；檢視者也能；重新整理還在", async ({ page, browser }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.e.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  const comment = page.getByTestId("comment");
  await comment.getByLabel("新增表情回應").click();
  await comment.getByRole("button", { name: "回應 👍" }).click();
  const chip = comment.getByRole("button", { name: /^👍 1$/ });
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toHaveAttribute("title", "阿工");
  await page.reload();
  await expect(page.getByTestId("comment").getByRole("button", { name: /^👍 1$/ })).toBeVisible();

  // 另一位（檢視者）也按 👍 → 變 2；自己再點一下取消 → 回到 1
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "session", value: s.v.split("=")[1], url: APP }]);
  const v = await ctx.newPage();
  await v.goto(`${APP}/projects/${s.P}/tasks/${s.T}`);
  await v.getByTestId("comment").getByRole("button", { name: /^👍 1$/ }).click();
  const two = v.getByTestId("comment").getByRole("button", { name: /^👍 2$/ });
  await expect(two).toHaveAttribute("title", "阿工、Vivi");
  await two.click();
  await expect(v.getByTestId("comment").getByRole("button", { name: /^👍 1$/ })).toHaveAttribute("aria-pressed", "false");
  await ctx.close();
});
