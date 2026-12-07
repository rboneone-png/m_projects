import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test } from "@playwright/test";
import { APP, adminCookie, api, createUser, db, loginCookie, mailsTo } from "./helpers";

const MCP = `${APP}/api/mcp`;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([
    createUser({ name: "老闆" }),
    createUser({ name: "Eddie" }),
    createUser({ name: "Vivi" }),
    createUser({ name: "路人" }),
  ]);
  const project = await db.project.create({
    data: {
      name: "MCP 專案",
      members: { create: [{ userId: owner.id, role: "owner" }, { userId: editor.id, role: "editor" }, { userId: viewer.id, role: "viewer" }] },
    },
  });
  const other = await db.project.create({ data: { name: "別人的專案", members: { create: { userId: outsider.id, role: "owner" } } } });
  const secret = await db.task.create({ data: { projectId: other.id, title: "別人的機密任務" } });
  const cookies = {
    owner: await loginCookie(owner.email),
    editor: await loginCookie(editor.email),
    viewer: await loginCookie(viewer.email),
    outsider: await loginCookie(outsider.email),
  };
  const token = async (who: keyof typeof cookies, scope: "read" | "write" = "write", name = "測試金鑰") =>
    (await api("POST", "/api/account/tokens", { cookie: cookies[who], body: { name, scope } })).body.token as string;
  return { owner, editor, viewer, outsider, P: project.id, OTHER: other.id, secretTask: secret.id, cookies, token };
}

async function connect(token: string) {
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return client;
}
type Result = { isError?: boolean; content: { type: string; text: string }[] };
const textOf = (r: unknown) => (r as Result).content.map((c) => c.text).join("\n");
/** 呼叫工具；成功回傳解析後的 JSON，工具回報錯誤（isError）回傳 { error: 訊息 } */
async function call(c: Client, name: string, args: Record<string, unknown> = {}) {
  const r = (await c.callTool({ name, arguments: args })) as Result;
  return r.isError ? { error: textOf(r) } : (JSON.parse(textOf(r)) as any); // eslint-disable-line @typescript-eslint/no-explicit-any
}

test.describe("金鑰管理 API", () => {
  test("建立：金鑰只回傳一次、資料庫只存雜湊；列表不含金鑰", async () => {
    const s = await setup();
    const r = await api("POST", "/api/account/tokens", { cookie: s.cookies.editor, body: { name: "  我的筆電  ", scope: "write" } });
    expect(r.status).toBe(200);
    expect(r.body.token).toMatch(/^mpk_[\w-]{43}$/);
    expect(r.body).toMatchObject({ name: "我的筆電", scope: "write", prefix: r.body.token.slice(0, 8), lastUsedAt: null });

    const row = await db.apiToken.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(row.tokenHash).toBe(sha256(r.body.token));
    expect(JSON.stringify(row)).not.toContain(r.body.token);

    const list = await api("GET", "/api/account/tokens", { cookie: s.cookies.editor });
    expect(list.body.tokens).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(r.body.token);
    expect((await api("GET", "/api/account/tokens", { cookie: s.cookies.viewer })).body.tokens).toEqual([]); // 看不到別人的
  });

  test("驗證：名稱 1～60 字、權限只能是 read／write、不能帶多的欄位；每人最多 10 把", async () => {
    const s = await setup();
    const post = (body: object) => api("POST", "/api/account/tokens", { cookie: s.cookies.owner, body });
    expect((await post({ name: "   ", scope: "read" })).status).toBe(400);
    expect((await post({ name: "x".repeat(61), scope: "read" })).status).toBe(400);
    expect((await post({ name: "好", scope: "admin" })).status).toBe(400);
    expect((await post({ name: "好", scope: "read", userId: "x" })).status).toBe(400);
    for (let i = 0; i < 10; i++) expect((await post({ name: `金鑰 ${i}`, scope: "read" })).status).toBe(200);
    const eleventh = await post({ name: "第 11 把", scope: "read" });
    expect(eleventh.status).toBe(403);
    expect(eleventh.body.error).toContain("最多 10 把");
  });

  test("撤銷：只能撤銷自己的（別人的 404）；撤銷後立刻失效；未登入 401；金鑰本身不能用來管理金鑰", async () => {
    const s = await setup();
    const token = await s.token("editor");
    const id = (await api("GET", "/api/account/tokens", { cookie: s.cookies.editor })).body.tokens[0].id;

    expect((await api("DELETE", `/api/account/tokens/${id}`, { cookie: s.cookies.viewer })).status).toBe(404);
    expect((await api("DELETE", `/api/account/tokens/${id}`)).status).toBe(401);
    expect((await api("GET", "/api/account/tokens")).status).toBe(401);
    expect((await api("POST", "/api/account/tokens", { body: { name: "x", scope: "read" } })).status).toBe(401);
    expect((await api("GET", "/api/account/tokens", { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);

    await (await connect(token)).close(); // 還有效
    expect((await api("DELETE", `/api/account/tokens/${id}`, { cookie: s.cookies.editor })).status).toBe(200);
    const after = await fetch(MCP, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" });
    expect(after.status).toBe(401);
    expect((await api("DELETE", `/api/account/tokens/${id}`, { cookie: s.cookies.editor })).status).toBe(404);
  });
});

test.describe("MCP 端點認證", () => {
  const post = (headers: Record<string, string>) =>
    fetch(MCP, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });

  test("沒有金鑰、金鑰錯誤、不是本站格式的金鑰：401；GET／DELETE：405", async () => {
    const none = await post({});
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe('Bearer realm="m-projects"');
    expect((await none.json()).error.message).toContain("存取金鑰");
    expect((await post({ authorization: "Bearer mpk_" + "x".repeat(43) })).status).toBe(401);
    expect((await post({ authorization: "Bearer not-our-token" })).status).toBe(401);
    expect((await post({ authorization: "Basic abc" })).status).toBe(401);
    for (const method of ["GET", "DELETE"]) {
      const r = await fetch(MCP, { method });
      expect(r.status).toBe(405);
      expect(r.headers.get("allow")).toBe("POST");
    }
  });

  test("使用後會更新「最後使用」時間", async () => {
    const s = await setup();
    const token = await s.token("viewer", "read");
    expect((await db.apiToken.findFirstOrThrow({ where: { userId: s.viewer.id } })).lastUsedAt).toBeNull();
    await (await connect(token)).close();
    expect((await db.apiToken.findFirstOrThrow({ where: { userId: s.viewer.id } })).lastUsedAt).not.toBeNull();
  });
});

test.describe("工具清單依權限", () => {
  test("唯讀金鑰只有讀取工具；可修改金鑰多出新增／修改工具", async () => {
    const s = await setup();
    const read = await connect(await s.token("editor", "read"));
    const names = async (c: Client) => (await c.listTools()).tools.map((t) => t.name).sort();
    expect(await names(read)).toEqual(["get_dashboard", "get_mech_project", "get_task", "list_mech_changes", "list_mech_projects", "list_members", "list_projects", "list_tasks"]);
    const write = await connect(await s.token("editor", "write"));
    expect(await names(write)).toEqual(["add_checklist_items", "add_comment", "create_task", "get_dashboard", "get_mech_project", "get_task", "list_mech_changes", "list_mech_projects", "list_members", "list_projects", "list_tasks", "update_task"]);
    const tools = (await write.listTools()).tools;
    expect(tools.find((t) => t.name === "list_tasks")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "create_task")?.annotations?.readOnlyHint).toBe(false);
    await Promise.all([read.close(), write.close()]);
  });

  test("唯讀金鑰呼叫寫入工具：被拒絕，什麼都沒有被建立", async () => {
    const s = await setup();
    const c = await connect(await s.token("editor", "read"));
    const r = await c.callTool({ name: "create_task", arguments: { projectId: s.P, title: "不該被建立" } }).then(
      (x) => textOf(x),
      (e: Error) => e.message,
    );
    expect(r).toMatch(/not found|找不到/i);
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(0);
    await c.close();
  });
});

test.describe("讀取工具", () => {
  test("list_projects 只列出自己參與的專案，並帶我的角色", async () => {
    const s = await setup();
    const ed = await connect(await s.token("editor"));
    expect(await call(ed, "list_projects")).toEqual([{ id: s.P, name: "MCP 專案", description: "", myRole: "editor", taskCount: 0 }]);
    const out = await connect(await s.token("outsider"));
    expect((await call(out, "list_projects")).map((p: { name: string }) => p.name)).toEqual(["別人的專案"]);
    await Promise.all([ed.close(), out.close()]);
  });

  test("list_members／list_tasks／get_task／get_dashboard：資料正確；別人的專案與任務一律「找不到」", async () => {
    const s = await setup();
    const mine = await db.task.create({ data: { projectId: s.P, title: "寫文件", assigneeId: s.editor.id, priority: "high", dueDate: new Date("2027-01-15T00:00:00Z") } });
    await db.task.create({ data: { projectId: s.P, title: "已完成", status: "done" } });
    await db.checklistItem.createMany({ data: [{ taskId: mine.id, text: "草稿", done: true, position: 0 }, { taskId: mine.id, text: "審稿", position: 1 }] });
    await db.comment.create({ data: { taskId: mine.id, authorId: s.owner.id, body: `@[Eddie](mention:${s.editor.id}) 麻煩了` } });
    await db.attachment.create({ data: { taskId: mine.id, filename: "規格.pdf", mimeType: "application/pdf", size: 123, storageKey: `${"a".repeat(32)}` } });

    const c = await connect(await s.token("viewer", "read"));
    expect((await call(c, "list_members", { projectId: s.P })).map((m: { name: string; role: string }) => `${m.name}:${m.role}`).sort()).toEqual(["Eddie:editor", "Vivi:viewer", "老闆:owner"]);

    const all = await call(c, "list_tasks", { projectId: s.P });
    expect(all).toHaveLength(2);
    expect(all.find((t: { id: string }) => t.id === mine.id)).toMatchObject({ title: "寫文件", priority: "high", dueDate: "2027-01-15", checklist: "1/2", assignee: { name: "Eddie" } });
    expect((await call(c, "list_tasks", { projectId: s.P, status: "done" })).map((t: { title: string }) => t.title)).toEqual(["已完成"]);
    expect((await call(c, "list_tasks", { projectId: s.P, assigneeId: s.editor.id })).map((t: { title: string }) => t.title)).toEqual(["寫文件"]);

    const detail = await call(c, "get_task", { taskId: mine.id });
    expect(detail).toMatchObject({ title: "寫文件", checklist: [{ text: "草稿", done: true }, { text: "審稿", done: false }], attachments: [{ filename: "規格.pdf", size: 123 }] });
    expect(detail.comments[0]).toMatchObject({ author: "老闆", body: "@Eddie 麻煩了" }); // 提及轉成純文字

    const dash = await call(c, "get_dashboard", { projectId: s.P });
    expect(dash).toMatchObject({ total: 2, open: 1, done: 1 });

    // 別人的專案／任務：和網站一樣當作不存在
    expect(await call(c, "list_members", { projectId: s.OTHER })).toEqual({ error: "找不到專案" });
    expect(await call(c, "list_tasks", { projectId: s.OTHER })).toEqual({ error: "找不到專案" });
    expect(await call(c, "get_task", { taskId: s.secretTask })).toEqual({ error: "找不到專案" });
    expect(await call(c, "get_dashboard", { projectId: s.OTHER })).toEqual({ error: "找不到專案" });
    expect(await call(c, "get_task", { taskId: "nope" })).toEqual({ error: "找不到任務" });
    await c.close();
  });
});

test.describe("寫入工具", () => {
  test("編輯者：新增、修改任務、留言、加檢查清單；記在活動紀錄並標示「透過 AI」；通知負責人", async () => {
    const s = await setup();
    const c = await connect(await s.token("editor", "write"));

    const created = await call(c, "create_task", { projectId: s.P, title: "  由 MCP 建立  ", priority: "high", assigneeId: s.viewer.id, dueDate: "2027-02-01" });
    expect(created).toMatchObject({ title: "由 MCP 建立", status: "todo", priority: "high", dueDate: "2027-02-01" });
    const act = await db.taskActivity.findFirstOrThrow({ where: { taskId: created.id, field: "created" } });
    expect(act).toMatchObject({ actorId: s.editor.id, viaAi: true });
    const note = (await api("GET", "/api/notifications", { cookie: s.cookies.viewer })).body.items[0];
    expect(note.message).toBe("Eddie 把任務「由 MCP 建立」指派給你（透過 AI）");

    const upd = await call(c, "update_task", { taskId: created.id, status: "in_progress", priority: "low", assigneeId: null, dueDate: null });
    expect(upd).toMatchObject({ status: "in_progress", priority: "low", assigneeId: null, dueDate: null });
    expect(await db.taskActivity.count({ where: { taskId: created.id, field: "status", viaAi: true } })).toBe(1);

    expect(await call(c, "add_checklist_items", { taskId: created.id, items: ["第一步", "第二步"] })).toEqual([{ text: "第一步", done: false }, { text: "第二步", done: false }]);
    const cm = await call(c, "add_comment", { taskId: created.id, body: "  從 AI 工具留言  " });
    expect((await db.comment.findUniqueOrThrow({ where: { id: cm.id } })).body).toBe("從 AI 工具留言");
    expect((await db.comment.findUniqueOrThrow({ where: { id: cm.id } })).authorId).toBe(s.editor.id);
    await c.close();
  });

  test("輸入錯誤回報原因：日期格式、空標題、不是成員的負責人、空的修改、過長的留言", async () => {
    const s = await setup();
    const c = await connect(await s.token("editor", "write"));
    const t = (await call(c, "create_task", { projectId: s.P, title: "任務" })).id;
    expect((await call(c, "update_task", { taskId: t, dueDate: "明天" })).error).toContain("截止日格式");
    expect((await call(c, "create_task", { projectId: s.P, title: "   " })).error).toContain("標題不能是空的");
    expect((await call(c, "create_task", { projectId: s.P, title: "x", assigneeId: s.outsider.id })).error).toContain("不是專案成員");
    expect((await call(c, "update_task", { taskId: t })).error).toBe("沒有要修改的欄位");
    expect((await call(c, "add_comment", { taskId: t, body: "   " })).error).toBe("留言不能是空的");
    expect((await call(c, "add_comment", { taskId: t, body: "x".repeat(5001) })).error).toContain("最多 5000 字");
    expect((await call(c, "add_checklist_items", { taskId: t, items: [] })).error).toBeTruthy();
    expect(await db.task.count({ where: { projectId: s.P } })).toBe(1);
    await c.close();
  });

  test("權限和網站一樣：檢視者可以留言但不能新增／修改；非成員一律找不到；金鑰不會給你沒有的權限", async () => {
    const s = await setup();
    const task = await db.task.create({ data: { projectId: s.P, title: "既有任務" } });
    const v = await connect(await s.token("viewer", "write"));
    expect(await call(v, "create_task", { projectId: s.P, title: "不行" })).toEqual({ error: "權限不足" });
    expect(await call(v, "update_task", { taskId: task.id, status: "done" })).toEqual({ error: "權限不足" });
    expect(await call(v, "add_checklist_items", { taskId: task.id, items: ["不行"] })).toEqual({ error: "權限不足" });
    expect((await call(v, "add_comment", { taskId: task.id, body: "檢視者也能留言" })).id).toBeTruthy();

    const out = await connect(await s.token("outsider", "write"));
    expect(await call(out, "create_task", { projectId: s.P, title: "不行" })).toEqual({ error: "找不到專案" });
    expect(await call(out, "update_task", { taskId: task.id, status: "done" })).toEqual({ error: "找不到專案" });
    expect(await call(out, "add_comment", { taskId: task.id, body: "不行" })).toEqual({ error: "找不到專案" });
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("todo");
    expect(await db.comment.count({ where: { taskId: task.id } })).toBe(1);
    await Promise.all([v.close(), out.close()]);
  });

  test("被移出專案後，同一把金鑰立刻看不到該專案", async () => {
    const s = await setup();
    const c = await connect(await s.token("editor", "write"));
    expect(await call(c, "list_projects")).toHaveLength(1);
    await db.projectMember.delete({ where: { projectId_userId: { projectId: s.P, userId: s.editor.id } } });
    expect(await call(c, "list_projects")).toEqual([]);
    expect(await call(c, "list_tasks", { projectId: s.P })).toEqual({ error: "找不到專案" });
    await c.close();
  });

  test("不寄信（MCP 的操作只產生站內通知）", async () => {
    const s = await setup();
    await db.user.update({ where: { id: s.viewer.id }, data: { emailNotifications: false } });
    const c = await connect(await s.token("editor", "write"));
    await call(c, "create_task", { projectId: s.P, title: "不寄信", assigneeId: s.viewer.id });
    expect(mailsTo(s.viewer.email)).toHaveLength(0);
    await c.close();
  });
});

test("多個 AI 工具同時連線互不影響（無狀態）", async () => {
  const s = await setup();
  const token = await s.token("editor", "read");
  const results = await Promise.all(
    Array.from({ length: 6 }, async () => {
      const c = await connect(token);
      const r = await call(c, "list_projects");
      await c.close();
      return r.length;
    }),
  );
  expect(results).toEqual([1, 1, 1, 1, 1, 1]);
});

test("瀏覽器：帳號設定建立金鑰（只顯示一次、附設定方式）、列表、撤銷", async ({ page }) => {
  const s = await setup();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await page.context().addCookies([{ name: "session", value: s.cookies.editor.split("=")[1], url: APP }]);
  await page.goto("/settings");

  const section = page.getByRole("region", { name: "AI 工具存取" });
  await expect(section.getByText("還沒有金鑰")).toBeVisible();
  await section.getByLabel("金鑰名稱").fill("我的筆電");
  await section.getByLabel("金鑰權限").selectOption("write");
  await section.getByRole("button", { name: "建立金鑰" }).click();

  const box = page.getByTestId("created-token");
  await expect(box).toContainText("這串金鑰只會顯示這一次");
  const token = await box.getByTestId("token-value").inputValue();
  expect(token).toMatch(/^mpk_/);
  await expect(box.getByRole("textbox", { name: "Claude Code 指令" })).toHaveValue(
    `claude mcp add --transport http m-projects ${APP}/api/mcp --header "Authorization: Bearer ${token}"`,
  );
  await box.getByRole("button", { name: "📋 複製" }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);

  // 這把金鑰真的能用
  const c = await connect(token);
  expect((await call(c, "list_projects"))[0].name).toBe("MCP 專案");
  await c.close();

  const row = page.getByTestId("token");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("我的筆電");
  await expect(row).toContainText("可修改");
  await expect(row).toContainText(`${token.slice(0, 8)}…`);
  await expect(row).not.toContainText(token); // 列表不含完整金鑰

  // 重新整理後不會再顯示金鑰
  await page.reload();
  await expect(page.getByTestId("created-token")).toHaveCount(0);
  await expect(page.getByTestId("token")).toContainText("最後使用"); // 剛剛用過

  // 撤銷
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "撤銷「我的筆電」" }).click();
  await expect(page.getByTestId("token")).toHaveCount(0);
  expect(await db.apiToken.count({ where: { userId: s.editor.id } })).toBe(0);
  const after = await fetch(MCP, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" });
  expect(after.status).toBe(401);
  expect(errors).toEqual([]);
});

test("機構件唯讀工具：列出、篩選、詳情、變更單；找不到回錯誤", async () => {
  const s = await setup();
  const R = Math.random().toString(36).slice(2, 7).toUpperCase();
  const code = `MCP-${R}`;
  const p = await db.mechProject.create({ data: { code, name: `機構${R}`, grade: "A", status: "進行中", due: "2000-01-01", pm: "Vivi" } }); // PM 是檢視者 Vivi：他看得到、其他人看不到
  await db.mechChange.create({ data: { no: `CR-${R}`, projectId: p.id, date: "2026-01-01", content: "改孔位", status: "待核准" } });
  const c = await connect(await s.token("viewer", "read"));
  const list = await call(c, "list_mech_projects", { grade: "A", onlyLate: true });
  const mine = list.find((x: { code: string }) => x.code === code);
  expect(mine).toMatchObject({ name: `機構${R}`, light: "red" });
  expect((await call(c, "list_mech_projects", { status: "已完成" })).find((x: { code: string }) => x.code === code)).toBeUndefined();
  expect(await call(c, "get_mech_project", { codeOrId: code })).toMatchObject({ code, changes: [{ no: `CR-${R}`, status: "待核准" }] });
  expect(await call(c, "get_mech_project", { codeOrId: "nope" })).toEqual({ error: "找不到機構件專案" });
  expect((await call(c, "list_mech_changes", { status: "待核准" })).some((x: { no: string }) => x.no === `CR-${R}`)).toBe(true);

  // 可見範圍：和自己無關的人看不到；管理者看全部
  const out = await connect(await s.token("outsider", "read"));
  expect((await call(out, "list_mech_projects")).some((x: { code: string }) => x.code === code)).toBe(false);
  expect(await call(out, "get_mech_project", { codeOrId: code })).toEqual({ error: "找不到機構件專案" });
  expect((await call(out, "list_mech_changes")).some((x: { no: string }) => x.no === `CR-${R}`)).toBe(false);
  const adm = await api("POST", "/api/account/tokens", { cookie: await adminCookie(), body: { name: "管理者金鑰", scope: "read" } });
  const ac = await connect(adm.body.token);
  expect((await call(ac, "list_mech_projects")).some((x: { code: string }) => x.code === code)).toBe(true);
  expect(await call(ac, "get_mech_project", { codeOrId: code })).toMatchObject({ code });
});
