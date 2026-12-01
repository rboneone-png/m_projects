import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth";
import { assertMember, PermissionError, requireRole, requireTaskRole } from "@/lib/permissions";
import { CreateTaskInput, UpdateTaskInput, proposeAction } from "./actions";

const client = new Anthropic();
const MODEL = "claude-opus-5-5";

const SYSTEM = `你是專案管理平台的 AI 助理，一律用繁體中文回答，簡短、先列重點。
- 需要資料時先用 list_* 工具查詢，不要猜 ID。
- 你只能看到、操作目前使用者有權限的專案。工具回傳「權限不足」時，直接告訴使用者，不要嘗試繞過。
- 新增或修改任務只能用 propose_* 工具「提出」，使用者確認後才會生效；提出後告訴使用者請按確認。
- 做摘要或風險分析時，特別指出逾期、高優先未開始、工作量過重的成員。`;

export type ChatMessage = { role: "user" | "assistant"; content: string };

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

export async function runAgent(user: CurrentUser, history: ChatMessage[], projectId?: string) {
  const proposed: { id: string; summary: string }[] = [];
  const json = (v: unknown) => JSON.stringify(v);

  // 所有工具都以「目前使用者」的權限執行
  const tools = [
    betaZodTool({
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
      name: "propose_create_task",
      description: "提出新增任務（需使用者確認後才會建立；需要編輯權限）",
      inputSchema: CreateTaskInput,
      run: guard(async (input) => {
        await requireRole(user.id, input.projectId, "editor");
        if (input.assigneeId) await assertMember(input.projectId, input.assigneeId);
        const a = await proposeAction(user.id, input.projectId, "create_task", input, `新增任務「${input.title}」`);
        proposed.push({ id: a.id, summary: a.summary });
        return `已提出，等待使用者確認（action ${a.id}）`;
      }),
    }),
    betaZodTool({
      name: "propose_update_task",
      description: "提出修改任務（狀態、優先級、負責人、截止日…），需使用者確認；需要編輯權限",
      inputSchema: UpdateTaskInput,
      run: guard(async (input) => {
        const task = await requireTaskRole(user.id, input.taskId, "editor");
        if (input.assigneeId) await assertMember(task.projectId, input.assigneeId);
        const changes = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "taskId"));
        const a = await proposeAction(
          user.id,
          task.projectId,
          "update_task",
          input,
          `修改任務「${task.title}」：${json(changes)}`,
        );
        proposed.push({ id: a.id, summary: a.summary });
        return `已提出，等待使用者確認（action ${a.id}）`;
      }),
    }),
  ];

  let system = `${SYSTEM}\n目前使用者：${user.name}（id ${user.id}）。`;
  if (projectId) {
    const role = await requireRole(user.id, projectId, "viewer");
    system += `\n使用者目前在專案 ${projectId} 的頁面，角色為 ${role}。`;
  }

  const final = await client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 16000,
    system,
    tools,
    output_config: { effort: "medium" },
    // 若安全分類器拒答，自動改由合適的備援模型接手
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    max_iterations: 10,
    messages: history,
  });

  const text =
    final.stop_reason === "refusal"
      ? "抱歉，這個請求無法處理。"
      : final.content
          .filter((b) => b.type === "text")
          .map((b) => b.text)
          .join("\n");

  return { text, proposed };
}
