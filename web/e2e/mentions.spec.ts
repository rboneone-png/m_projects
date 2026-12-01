import { expect, test } from "@playwright/test";
import { APP, api, createUser, db, loginCookie } from "./helpers";
import { activeMentionQuery, decodeMentions, encodeMentions, mentionIds, mentionToken } from "../src/lib/mentions";

async function setup() {
  const [owner, alice, bob, outsider] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Alice" }),
    createUser({ name: "Bob" }),
    createUser({ name: "路人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "提及測試專案",
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: alice.id, role: "viewer" },
          { userId: bob.id, role: "editor" },
        ],
      },
    },
  });
  const [o, a, b, x] = await Promise.all([owner, alice, bob, outsider].map((u) => loginCookie(u.email)));
  const T = (await api("POST", "/api/tasks", { cookie: o, body: { projectId: project.id, title: "首頁改版" } })).body.id as string;
  await api("PATCH", `/api/tasks/${T}`, { cookie: o, body: { assigneeId: bob.id } });
  return { owner, alice, bob, outsider, P: project.id, T, o, a, b, x };
}

type N = { type: string; message: string };
const list = async (cookie: string) => (await api("GET", "/api/notifications", { cookie })).body.items as N[];
const tok = (u: { id: string; name: string }) => mentionToken(u);

test.describe("提及格式（純函式）", () => {
  test("encode / decode / 解析", () => {
    const picked = [
      { id: "u1", name: "王小" },
      { id: "u2", name: "王小明" },
      { id: "u3", name: "Bob" },
    ];
    const enc = encodeMentions("@王小明 和 @王小 請看，@Bobby 不是 @Bob。寄到 a@Bob.com", picked);
    expect(enc).toBe("@[王小明](mention:u2) 和 @[王小](mention:u1) 請看，@Bobby 不是 @[Bob](mention:u3)。寄到 a@Bob.com");
    expect(mentionIds(enc)).toEqual(["u2", "u1", "u3"]);
    expect(decodeMentions(enc).text).toBe("@王小明 和 @王小 請看，@Bobby 不是 @Bob。寄到 a@Bob.com");
    // 名字裡會破壞格式的字元會被拿掉
    expect(mentionToken({ id: "u9", name: "A]](x)" })).toBe("@[Ax](mention:u9)");
    expect(activeMentionQuery("嗨 @Al")).toBe("Al");
    expect(activeMentionQuery("你好@")).toBe("");
    expect(activeMentionQuery("mail me a@b")).toBeNull();
    expect(activeMentionQuery("@Al ice")).toBeNull();
  });
});

test.describe("提及通知", () => {
  test("被提及的人收到「提到你」；負責人收一般留言通知；同一人不會收兩則", async () => {
    const s = await setup();
    await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.o, body: { body: `${tok(s.alice)} 幫忙看一下設計稿` } });
    expect(await list(s.a)).toMatchObject([{ type: "mention", message: "老闆 在任務「首頁改版」提到你：@Alice 幫忙看一下設計稿" }]);
    expect((await list(s.b)).map((n) => n.type)).toEqual(["comment", "assigned"]);

    // 提及負責人：只收「提到你」，不會再多一則一般留言
    await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.o, body: { body: `${tok(s.bob)} 進度？` } });
    const b = await list(s.b);
    expect(b.map((n) => n.type)).toEqual(["mention", "comment", "assigned"]);
  });

  test("提及非成員、自己、不存在的 ID：不通知", async () => {
    const s = await setup();
    const body = `${tok(s.outsider)} ${tok(s.owner)} ${tok({ id: "nope", name: "幽靈" })}`;
    const r = await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.o, body: { body } });
    expect(r.status).toBe(200);
    expect(await db.notification.count({ where: { userId: { in: [s.outsider.id, s.owner.id] } } })).toBe(0);
  });

  test("編輯留言：只通知新加入的提及", async () => {
    const s = await setup();
    const c = (await api("POST", `/api/tasks/${s.T}/comments`, { cookie: s.b, body: { body: `${tok(s.alice)} 你好` } })).body;
    expect((await list(s.a)).filter((n) => n.type === "mention")).toHaveLength(1);

    await api("PATCH", `/api/comments/${c.id}`, { cookie: s.b, body: { body: `${tok(s.alice)} 你好（改字）` } });
    expect((await list(s.a)).filter((n) => n.type === "mention")).toHaveLength(1); // 沒有重複通知

    await api("PATCH", `/api/comments/${c.id}`, { cookie: s.b, body: { body: `${tok(s.alice)} ${tok(s.owner)} 你好` } });
    expect((await list(s.o)).filter((n) => n.type === "mention")).toHaveLength(1);
    expect((await list(s.a)).filter((n) => n.type === "mention")).toHaveLength(1);
  });
});

test("瀏覽器：輸入 @ 選成員、顯示標籤、編輯時還原成 @名字", async ({ page }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "session", value: s.b.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);

  const box = page.getByLabel("新增留言");
  await box.fill("請 ");
  await box.pressSequentially("@al");
  const options = page.getByRole("listbox", { name: "提及成員" }).getByRole("option");
  await expect(options).toHaveText(["@Alice"]); // 自己（Bob）不在名單，篩選不分大小寫
  await box.press("Enter");
  await expect(box).toHaveValue("請 @Alice ");
  await box.pressSequentially("幫忙 @");
  await expect(options).toHaveCount(2); // Alice、老闆
  // ↑ 從第一個繞到最後一個、↓ 繞回第一個
  await box.press("ArrowUp");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  const picked = (await options.nth(1).textContent())!; // "@Alice" 或 "@老闆"
  await box.press("Tab");
  await expect(box).toHaveValue(`請 @Alice 幫忙 ${picked} `);
  await box.press("Escape");
  await box.press("Control+Enter");

  const pickedUser = picked === "@Alice" ? s.alice : s.owner;
  const comment = page.getByTestId("comment").last();
  await expect(comment.getByTestId("mention")).toHaveText(["@Alice", picked]);
  const saved = await db.comment.findFirstOrThrow({ where: { taskId: s.T }, orderBy: { createdAt: "desc" } });
  expect(saved.body).toBe(`請 ${tok(s.alice)} 幫忙 ${tok(pickedUser)}`);
  expect((await list(s.a)).filter((n) => n.type === "mention")).toHaveLength(1);

  // 編輯：框裡顯示 @名字，加上新的提及後存檔；只有新提及的人收到通知
  const other = pickedUser === s.alice ? s.owner : s.alice;
  await comment.getByRole("button", { name: "編輯" }).click();
  const edit = page.getByLabel("編輯留言");
  await expect(edit).toHaveValue(`請 @Alice 幫忙 ${picked}`);
  await edit.press("Control+End");
  await edit.pressSequentially(` @${other.name.slice(0, 1)}`);
  await edit.press("Enter");
  await comment.getByRole("button", { name: "儲存" }).click();
  await expect(comment.getByTestId("mention")).toHaveText(["@Alice", picked, `@${other.name}`]);
  expect((await list(s.o)).filter((n) => n.type === "mention")).toHaveLength(1);
  expect((await list(s.a)).filter((n) => n.type === "mention")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("顯示名稱以成員資料為準，不能偽造；已離開的成員顯示為灰色文字", async ({ page }) => {
  const s = await setup();
  await api("POST", `/api/tasks/${s.T}/comments`, {
    cookie: s.o,
    body: { body: `@[老闆](mention:${s.alice.id}) 和 ${tok(s.outsider)} [連結](javascript:alert(1))` },
  });
  await page.context().addCookies([{ name: "session", value: s.o.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  const mentions = page.getByTestId("comment").last().getByTestId("mention");
  await expect(mentions).toHaveText(["@Alice", "@路人"]);
  await expect(mentions.last()).toHaveClass(/text-slate-500/);
  await expect(page.locator("a[href^='javascript']")).toHaveCount(0);
});

test("在文字中間選成員後，游標停在插入的名字後面，可以直接接著打字", async ({ page }) => {
  const s = await setup();
  await page.context().addCookies([{ name: "session", value: s.b.split("=")[1], url: APP }]);
  await page.goto(`/projects/${s.P}/tasks/${s.T}`);
  const box = page.getByLabel("新增留言");
  await box.fill("請 看一下");
  await box.press("Control+Home");
  await box.press("ArrowRight");
  await box.press("ArrowRight");
  await box.pressSequentially("@al");
  await box.press("Enter");
  await box.pressSequentially("幫忙"); // 不等待，立刻接著打
  await expect(box).toHaveValue("請 @Alice 幫忙看一下");
});
