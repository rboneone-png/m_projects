import { expect, test } from "@playwright/test";
import { api, createUser, db, loginCookie } from "./helpers";

/** 每次執行建立自己的專案與成員：owner / editor / viewer / 非成員 */
async function setup() {
  const [owner, editor, viewer, outsider] = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
  const project = await db.project.create({
    data: {
      name: "權限測試專案",
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: editor.id, role: "editor" },
          { userId: viewer.id, role: "viewer" },
        ],
      },
      tasks: { create: [{ title: "既有任務" }] },
    },
    include: { tasks: true },
  });
  const privateProject = await db.project.create({
    data: { name: "私人專案", members: { create: [{ userId: owner.id, role: "owner" }] } },
  });
  const [o, e, v, x] = await Promise.all([owner, editor, viewer, outsider].map((u) => loginCookie(u.email)));
  return { owner, editor, viewer, outsider, P: project.id, T: project.tasks[0].id, PRIV: privateProject.id, o, e, v, x };
}

test.describe("登入", () => {
  test("未登入：API 回 401、頁面導向登入", async () => {
    expect((await api("GET", "/api/projects")).status).toBe(401);
    const page = await api("GET", "/");
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toContain("/login");
  });

  test("錯誤密碼回 401，訊息不透露帳號是否存在", async () => {
    const u = await createUser();
    const wrong = await api("POST", "/api/auth/login", { body: { email: u.email, password: "wrong-password" } });
    const none = await api("POST", "/api/auth/login", { body: { email: "nobody@example.com", password: "x" } });
    expect(wrong.status).toBe(401);
    expect(none.status).toBe(401);
    expect(wrong.body.error).toBe(none.body.error);
  });

  test("登出後舊 cookie 失效", async () => {
    const u = await createUser();
    const cookie = await loginCookie(u.email);
    expect((await api("GET", "/api/projects", { cookie })).status).toBe(200);
    expect((await api("POST", "/api/auth/logout", { cookie })).status).toBe(200);
    expect((await api("GET", "/api/projects", { cookie })).status).toBe(401);
  });
});

test.describe("專案權限", () => {
  test("只看得到自己參與的專案，非成員一律 404", async () => {
    const s = await setup();
    const mine = (await api("GET", "/api/projects", { cookie: s.o })).body.map((p: { id: string }) => p.id);
    expect(mine).toEqual(expect.arrayContaining([s.P, s.PRIV]));
    const editors = (await api("GET", "/api/projects", { cookie: s.e })).body.map((p: { id: string }) => p.id);
    expect(editors).toContain(s.P);
    expect(editors).not.toContain(s.PRIV);

    expect((await api("GET", `/api/projects/${s.PRIV}`, { cookie: s.e })).status).toBe(404);
    expect((await api("GET", `/projects/${s.PRIV}`, { cookie: s.e })).status).toBe(404);
    expect((await api("GET", `/api/projects/${s.P}`, { cookie: s.x })).status).toBe(404);
  });

  test("檢視者唯讀、編輯者可改任務", async () => {
    const s = await setup();
    expect((await api("GET", `/api/projects/${s.P}`, { cookie: s.v })).status).toBe(200);
    expect((await api("POST", "/api/tasks", { cookie: s.v, body: { projectId: s.P, title: "x" } })).status).toBe(403);
    expect((await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.v, body: { status: "done" } })).status).toBe(403);

    expect((await api("POST", "/api/tasks", { cookie: s.e, body: { projectId: s.P, title: "編輯者的任務" } })).status).toBe(200);
    expect((await api("PATCH", `/api/tasks/${s.T}`, { cookie: s.e, body: { status: "done" } })).status).toBe(200);
    expect((await api("POST", "/api/tasks", { cookie: s.e, body: { projectId: s.PRIV, title: "x" } })).status).toBe(404);
  });

  test("只有擁有者能管理成員，角色變更立即生效", async () => {
    const s = await setup();
    const members = `/api/projects/${s.P}/members`;
    expect((await api("POST", members, { cookie: s.e, body: { email: s.viewer.email, role: "owner" } })).status).toBe(403);

    expect((await api("POST", members, { cookie: s.o, body: { email: s.viewer.email, role: "editor" } })).status).toBe(200);
    expect((await api("POST", "/api/tasks", { cookie: s.v, body: { projectId: s.P, title: "升級後" } })).status).toBe(200);

    expect((await api("DELETE", members, { cookie: s.o, body: { userId: s.viewer.id } })).status).toBe(200);
    expect((await api("GET", `/api/projects/${s.P}`, { cookie: s.v })).status).toBe(404);
  });

  test("AI 提案：只有提出者能確認，且確認時重新檢查權限", async () => {
    const s = await setup();
    const mk = (userId: string) =>
      db.pendingAction.create({
        data: { userId, projectId: s.P, type: "create_task", summary: "t", payload: JSON.stringify({ projectId: s.P, title: "AI 任務" }) },
      });
    const [a1, a2, a3] = [await mk(s.editor.id), await mk(s.viewer.id), await mk(s.editor.id)];
    const decide = (cookie: string, id: string, decision: string) => api("POST", `/api/actions/${id}`, { cookie, body: { decision } });

    expect((await decide(s.v, a1.id, "approve")).status).toBe(404); // 別人的
    expect((await decide(s.v, a2.id, "approve")).status).toBe(403); // 檢視者不能寫入
    expect((await decide(s.e, a1.id, "approve")).status).toBe(200);
    expect((await decide(s.e, a1.id, "approve")).status).toBe(403); // 已處理
    expect((await decide(s.e, a3.id, "reject")).status).toBe(200);
  });
});
