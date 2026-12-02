import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { toDateOnly } from "@/lib/dates";
import { PermissionError, requireRole, requireTaskRole } from "@/lib/permissions";
import { createTask, getTaskDetail, LIMITS, TaskInputError, TaskPatch, updateTask } from "@/lib/tasks";
import { addItems } from "@/lib/checklist";
import { notifyComment } from "@/lib/notifications";
import { mentionsToPlain } from "@/lib/mentions";
import { getDashboard } from "@/lib/dashboard";
import type { Scope } from "@/lib/apiTokens";

/**
 * MCP server：讓 Claude Desktop、Claude Code 等支援 MCP 的 AI 工具，用「個人存取金鑰」查詢與操作專案。
 * - 金鑰代表建立者本人：每個工具都和網站一樣檢查專案角色（檢視者只能讀與留言、編輯者可以新增修改、非成員一律找不到）
 * - read 金鑰只註冊讀取工具；write 金鑰才有新增／修改工具（工具清單本身就反映權限）
 * - 寫入會記在活動紀錄並標示「透過 AI」，和網站上的 AI 助理一樣
 * - 無狀態：每個請求建立一個 server，不需要 session
 */
type Ctx = { user: { id: string; name: string; email: string }; scope: Scope };

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 1) }] });
const fail = (message: string) => ({ isError: true as const, content: [{ type: "text" as const, text: message }] });

/** 工具內的錯誤（權限、輸入）回給 AI 當作結果，讓它能告訴使用者原因；非預期的錯誤只記 log */
async function guarded(fn: () => Promise<unknown>) {
  try {
    return text(await fn());
  } catch (e) {
    if (e instanceof PermissionError || e instanceof TaskInputError) return fail(e.message);
    if (e instanceof z.ZodError) return fail(e.issues[0]?.message ?? "輸入格式不正確");
    console.error("[mcp] 工具執行失敗", e);
    return fail("伺服器發生錯誤，請稍後再試");
  }
}

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const Status = z.enum(["todo", "in_progress", "done"]);
const Priority = z.enum(["low", "medium", "high"]);

export function buildMcpServer({ user, scope }: Ctx) {
  const actor = { userId: user.id, name: user.name, viaAi: true };
  const server = new McpServer(
    { name: "m-projects", version: "1.0.0" },
    {
      instructions:
        "M Projects 專案管理平台。先用 list_projects 取得專案 id，再用 list_tasks／get_task 查任務；日期格式 YYYY-MM-DD。" +
        "你代表金鑰的擁有者操作，權限和他在網站上一樣；遇到「權限不足」或「找不到」就直接告訴使用者，不要嘗試繞過。",
    },
  );

  // ---- 讀取 ----
  server.registerTool(
    "list_projects",
    { description: "列出我參與的專案（id、名稱、描述、我的角色、任務數）", annotations: READ },
    () =>
      guarded(async () => {
        const ms = await db.projectMember.findMany({
          where: { userId: user.id },
          include: { project: { include: { _count: { select: { tasks: true } } } } },
          orderBy: { project: { createdAt: "desc" } },
        });
        return ms.map((m) => ({ id: m.project.id, name: m.project.name, description: m.project.description, myRole: m.role, taskCount: m.project._count.tasks }));
      }),
  );

  server.registerTool(
    "list_members",
    { description: "列出某專案的成員（使用者 id、名稱、角色）；指派任務要用這裡的 id", inputSchema: { projectId: z.string() }, annotations: READ },
    ({ projectId }) =>
      guarded(async () => {
        await requireRole(user.id, projectId, "viewer");
        const ms = await db.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } });
        return ms.map((m) => ({ id: m.user.id, name: m.user.name, role: m.role }));
      }),
  );

  server.registerTool(
    "list_tasks",
    {
      description: "列出某專案的任務（最多 300 筆），可依狀態或負責人篩選。含優先級、負責人、截止日（YYYY-MM-DD）與檢查清單進度",
      inputSchema: { projectId: z.string(), status: Status.optional(), assigneeId: z.string().optional() },
      annotations: READ,
    },
    ({ projectId, status, assigneeId }) =>
      guarded(async () => {
        await requireRole(user.id, projectId, "viewer");
        const tasks = await db.task.findMany({
          where: { projectId, ...(status ? { status } : {}), ...(assigneeId ? { assigneeId } : {}) },
          include: { assignee: { select: { id: true, name: true } }, checklist: { select: { done: true } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 300,
        });
        return tasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          assignee: t.assignee,
          dueDate: t.dueDate ? toDateOnly(t.dueDate) : null,
          checklist: t.checklist.length ? `${t.checklist.filter((c) => c.done).length}/${t.checklist.length}` : null,
        }));
      }),
  );

  server.registerTool(
    "get_task",
    { description: "查看單一任務的詳情：描述、負責人、截止日、檢查清單、附件清單、最近 20 則留言與活動紀錄", inputSchema: { taskId: z.string() }, annotations: READ },
    ({ taskId }) =>
      guarded(async () => {
        await requireTaskRole(user.id, taskId, "viewer");
        const t = await getTaskDetail(taskId);
        return {
          id: t.id,
          projectId: t.projectId,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          assignee: t.assignee,
          dueDate: t.dueDate ? toDateOnly(t.dueDate) : null,
          checklist: t.checklist.map((c) => ({ text: c.text, done: c.done })),
          attachments: t.attachments.map((a) => ({ filename: a.filename, size: a.size })), // 只有清單，不含檔案內容
          comments: t.comments.slice(-20).map((c) => ({ author: c.author?.name ?? "已刪除的使用者", body: mentionsToPlain(c.body), createdAt: c.createdAt })),
          activities: t.activities.slice(0, 20).map((a) => ({ actor: a.actor?.name, field: a.field, from: a.fromValue, to: a.toValue, viaAi: a.viaAi, at: a.createdAt })),
        };
      }),
  );

  server.registerTool(
    "get_dashboard",
    { description: "某專案的統計：未完成、最近 7 天完成、已逾期、完成率、狀態分布、每位成員的工作量、最近 8 週每週完成數", inputSchema: { projectId: z.string() }, annotations: READ },
    ({ projectId }) =>
      guarded(async () => {
        await requireRole(user.id, projectId, "viewer");
        return getDashboard(projectId);
      }),
  );

  if (scope !== "write") return server;

  // ---- 新增／修改（write 金鑰） ----
  server.registerTool(
    "create_task",
    {
      description: "在某專案新增任務（需要編輯者以上角色）。負責人要用 list_members 查到的使用者 id，且必須是專案成員",
      inputSchema: {
        projectId: z.string(),
        title: z.string(),
        description: z.string().optional(),
        priority: Priority.optional(),
        assigneeId: z.string().optional(),
        dueDate: z.string().optional().describe("截止日 YYYY-MM-DD"),
      },
      annotations: WRITE,
    },
    ({ projectId, ...input }) =>
      guarded(async () => {
        await requireRole(user.id, projectId, "editor");
        const t = await createTask(projectId, input, actor);
        return { id: t.id, title: t.title, status: t.status, priority: t.priority, dueDate: t.dueDate ? toDateOnly(t.dueDate) : null };
      }),
  );

  server.registerTool(
    "update_task",
    {
      description: "修改任務的標題、描述、狀態、優先級、負責人或截止日（需要編輯者以上角色）；沒給的欄位不變。assigneeId、dueDate 給 null 代表清除",
      inputSchema: {
        taskId: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        status: Status.optional(),
        priority: Priority.optional(),
        assigneeId: z.string().nullable().optional(),
        dueDate: z.string().nullable().optional().describe("截止日 YYYY-MM-DD；null 清除"),
      },
      annotations: WRITE,
    },
    ({ taskId, ...fields }) =>
      guarded(async () => {
        await requireTaskRole(user.id, taskId, "editor");
        const patch = TaskPatch.parse(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)));
        if (!Object.keys(patch).length) throw new TaskInputError("沒有要修改的欄位");
        const t = await updateTask(taskId, patch, actor);
        return { id: t.id, title: t.title, status: t.status, priority: t.priority, assigneeId: t.assigneeId, dueDate: t.dueDate ? toDateOnly(t.dueDate) : null };
      }),
  );

  server.registerTool(
    "add_comment",
    { description: "在任務下留言（專案成員都可以，包含檢視者）；負責人和先前留言的人會收到通知", inputSchema: { taskId: z.string(), body: z.string().describe("留言內容，可用 Markdown") }, annotations: WRITE },
    ({ taskId, body }) =>
      guarded(async () => {
        const task = await requireTaskRole(user.id, taskId, "viewer");
        const text = body.trim();
        if (!text) throw new TaskInputError("留言不能是空的");
        if (text.length > LIMITS.comment) throw new TaskInputError(`留言最多 ${LIMITS.comment} 字`);
        const c = await db.comment.create({ data: { taskId, authorId: user.id, body: text } });
        await notifyComment(task, text, { id: user.id, name: user.name });
        return { id: c.id };
      }),
  );

  server.registerTool(
    "add_checklist_items",
    { description: "在任務加上檢查清單項目（需要編輯者以上角色；一次最多 20 項、每項 200 字）", inputSchema: { taskId: z.string(), items: z.array(z.string()) }, annotations: WRITE },
    ({ taskId, items }) =>
      guarded(async () => {
        await requireTaskRole(user.id, taskId, "editor");
        const all = await addItems(taskId, items, actor);
        return all.map((c) => ({ text: c.text, done: c.done }));
      }),
  );

  return server;
}
