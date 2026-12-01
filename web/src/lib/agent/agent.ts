import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth";
import { assertMember, PermissionError, requireRole, requireTaskRole } from "@/lib/permissions";
import { AddChecklistInput, CreateTaskInput, UpdateTaskInput, proposeAction } from "./actions";
import { getTaskDetail } from "@/lib/tasks";
import { mentionsToPlain } from "@/lib/mentions";
import type { AgentEvent } from "./events";

export type { AgentEvent } from "./events";

const client = new Anthropic();
// 預設用 Sonnet 5.5（價格約 Opus 5.5 的一半）；要換模型設定環境變數 AI_MODEL
export const MODEL = process.env.AI_MODEL || "claude-sonnet-5-5";
const MAX_RETRIES = 2;

const SYSTEM = `你是專案管理平台的 AI 助理，一律用繁體中文回答，簡短、先列重點。
- 需要資料時先用 list_* 工具查詢，不要猜 ID；要看任務描述或留言時用 get_task。
- 你只能看到、操作目前使用者有權限的專案。工具回傳「權限不足」時，直接告訴使用者，不要嘗試繞過。
- 新增或修改任務只能用 propose_* 工具「提出」，使用者確認後才會生效；提出後告訴使用者請按確認。
- 使用者要把任務拆成步驟時，用 propose_add_checklist（既有任務）或在 propose_create_task 附上 checklist（新任務）。
- 做摘要或風險分析時，特別指出逾期、高優先未開始、工作量過重的成員。`;

export type ChatMessage = { role: "user" | "assistant"; content: string };

class TruncatedToolInput extends Error {}

/** 工具內的權限錯誤回給模型當作結果，而不是讓整個請求失敗 */
const guard =
  <A,>(fn: (a: A) => Promise<string>) =>
  async (a: A) => {
    try {
      return await fn(a);
    } catch (e) {
      if (e instanceof PermissionError) return `錯誤：${e.message}`;
      throw e;
    }
  };

/** 所有工具都以「目前使用者」的權限執行 */
function buildTools(user: CurrentUser, emit: (e: AgentEvent) => void) {
  const json = (v: unknown) => JSON.stringify(v);
  // 串流時讓工具參數邊產生邊送出，而不是整段緩衝後才到
  const common = { eager_input_streaming: true } as const;

  const onProposal = (a: { id: string; summary: string }) => {
    emit({ type: "proposal", id: a.id, summary: a.summary });
    return `已提出，等待使用者確認（action ${a.id}）`;
  };

  return [
    betaZodTool({
      ...common,
      name: "list_projects",
      description: "列出目前使用者參與的專案（id、名稱、描述、我的角色、任務數）",
      inputSchema: z.object({}),
      run: guard(async () => {
        const ms = await db.projectMember.findMany({
          where: { userId: user.id },
          include: { project: { include: { _count: { select: { tasks: true } } } } },
        });
        return json(ms.map((m) => ({ ...m.project, myRole: m.role })));
      }),
    }),
    betaZodTool({
      ...common,
      name: "list_members",
      description: "列出某專案的成員（使用者 id、名稱、角色）",
      inputSchema: z.object({ projectId: z.string() }),
      run: guard(async ({ projectId }) => {
        await requireRole(user.id, projectId, "viewer");
        const ms = await db.projectMember.findMany({
          where: { projectId },
          include: { user: { select: { id: true, name: true } } },
        });
        return json(ms.map((m) => ({ ...m.user, role: m.role })));
      }),
    }),
    betaZodTool({
      ...common,
      name: "list_tasks",
      description: "列出某專案的任務，可依狀態篩選。回傳含負責人、截止日、優先級。",
      inputSchema: z.object({
        projectId: z.string(),
        status: z.enum(["todo", "in_progress", "done"]).optional(),
      }),
      run: guard(async ({ projectId, status }) => {
        await requireRole(user.id, projectId, "viewer");
        return json(
          await db.task.findMany({
            where: { projectId, ...(status ? { status } : {}) },
            include: { assignee: { select: { id: true, name: true } } },
          }),
        );
      }),
    }),
    betaZodTool({
      ...common,
      name: "get_task",
      description: "查看單一任務的詳情：描述、負責人、截止日、檢查清單、最近的留言與活動紀錄",
      inputSchema: z.object({ taskId: z.string() }),
      run: guard(async ({ taskId }) => {
        await requireTaskRole(user.id, taskId, "viewer");
        const t = await getTaskDetail(taskId);
        return json({
          ...t,
          checklist: t.checklist.map((c) => ({ text: c.text, done: c.done })),
          // AI 只看到附件清單，不讀檔案內容
          attachments: t.attachments.map((a) => ({ filename: a.filename, size: a.size, uploader: a.uploader?.name })),
          comments: t.comments.slice(-20).map((c) => ({ author: c.author?.name ?? "已刪除的使用者", body: mentionsToPlain(c.body), createdAt: c.createdAt })),
          activities: t.activities.slice(0, 20).map((a) => ({ actor: a.actor?.name, field: a.field, from: a.fromValue, to: a.toValue, viaAi: a.viaAi, at: a.createdAt })),
        });
      }),
    }),
    betaZodTool({
      ...common,
      name: "propose_create_task",
      description: "提出新增任務，可附檢查清單（需使用者確認後才會建立；需要編輯權限）",
      inputSchema: CreateTaskInput,
      run: guard(async (input) => {
        await requireRole(user.id, input.projectId, "editor");
        if (input.assigneeId) await assertMember(input.projectId, input.assigneeId);
        return onProposal(
          await proposeAction(
            user.id,
            input.projectId,
            "create_task",
            input,
            `新增任務「${input.title}」${input.checklist ? `（含 ${input.checklist.length} 個檢查項目）` : ""}`,
          ),
        );
      }),
    }),
    betaZodTool({
      ...common,
      name: "propose_update_task",
      description: "提出修改任務（狀態、優先級、負責人、截止日…），需使用者確認；需要編輯權限",
      inputSchema: UpdateTaskInput,
      run: guard(async (input) => {
        const task = await requireTaskRole(user.id, input.taskId, "editor");
        if (input.assigneeId) await assertMember(task.projectId, input.assigneeId);
        const changes = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "taskId"));
        return onProposal(
          await proposeAction(user.id, task.projectId, "update_task", input, `修改任務「${task.title}」：${json(changes)}`),
        );
      }),
    }),
    betaZodTool({
      ...common,
      name: "propose_add_checklist",
      description: "提出在既有任務加上檢查清單項目（例如把任務拆成步驟），需使用者確認；需要編輯權限",
      inputSchema: AddChecklistInput,
      run: guard(async (input) => {
        const task = await requireTaskRole(user.id, input.taskId, "editor");
        const list = input.items.map((x) => `・${x}`).join("\n");
        return onProposal(
          await proposeAction(user.id, task.projectId, "add_checklist", input, `在任務「${task.title}」加上 ${input.items.length} 個檢查項目：\n${list}`),
        );
      }),
    }),
  ];
}

/** 串流開始前呼叫：權限錯誤在這裡丟出，讓 API 回正確狀態碼 */
export async function buildSystemPrompt(user: CurrentUser, projectId?: string) {
  let system = `${SYSTEM}\n目前使用者：${user.name}（id ${user.id}）。`;
  if (projectId) {
    const role = await requireRole(user.id, projectId, "viewer");
    system += `\n使用者目前在專案 ${projectId} 的頁面，角色為 ${role}。`;
  }
  return system;
}

/** 執行 Agent 並把過程以事件送出。API 錯誤往外丟，由呼叫端轉成 error 事件。 */
export async function streamAgent(opts: {
  user: CurrentUser;
  system: string;
  history: ChatMessage[];
  emit: (e: AgentEvent) => void;
  signal: AbortSignal;
}) {
  const { user, system, history, emit, signal } = opts;

  let runner = client.beta.messages.toolRunner(
    {
      model: MODEL,
      max_tokens: 64000,
      system,
      tools: buildTools(user, emit),
      output_config: { effort: "medium" },
      // 若安全分類器拒答，自動改由合適的備援模型接手
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_iterations: 10,
      messages: history,
      stream: true,
      // 不用 Message Threads：每次請求本來就送完整對話、回合數少；
      // 關掉後斷線重試可直接用完整對話重跑，也不受 Threads 不支援 ZDR 的限制
      thread: false,
    },
    { signal },
  );

  for (let attempt = 0; ; attempt++) {
    try {
      for await (const messageStream of runner) {
        emit({ type: "turn" });
        for await (const event of messageStream) {
          if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
            emit({ type: "tool", name: event.content_block.name });
          } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            emit({ type: "text", text: event.delta.text });
          }
        }
        const message = await messageStream.finalMessage();
        attempt = 0; // 上限是「連續」失敗次數

        // 被截斷的工具參數仍可能通過 schema 驗證，不能執行
        if (message.stop_reason === "max_tokens" && message.content.some((b) => b.type === "tool_use"))
          throw new TruncatedToolInput("回覆過長被截斷，請把需求拆小一點再試");
        if (message.stop_reason === "refusal") {
          emit({ type: "text", text: "\n抱歉，這個請求無法處理。" });
          break; // 拒答時不執行該輪的工具
        }
      }
      return;
    } catch (err) {
      if (signal.aborted) return; // 使用者按了停止
      if (err instanceof Anthropic.APIError || err instanceof TruncatedToolInput || attempt >= MAX_RETRIES) throw err;
      // 連線中斷或工具參數無法解析：從目前對話狀態重跑這一輪（已完成的工具不會重跑）
      emit({ type: "retry" });
      runner = client.beta.messages.toolRunner({ ...runner.params, thread: false }, { signal }); // params 不含 thread 設定，要重新指定
    }
  }
}

export function describeError(err: unknown): string {
  if (err instanceof TruncatedToolInput) return err.message;
  if (err instanceof Anthropic.AuthenticationError) return "ANTHROPIC_API_KEY 無效";
  if (err instanceof Anthropic.RateLimitError) return "請求太頻繁，請稍後再試";
  if (err instanceof Anthropic.APIError) return `Claude API 錯誤（${err.status}）`;
  return "AI 助理發生錯誤";
}
