import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { CreateTaskInput, UpdateTaskInput, proposeAction } from "./actions";

const client = new Anthropic();
const MODEL = "claude-opus-5-5";

const SYSTEM = `你是專案管理平台的 AI 助理，一律用繁體中文回答，簡短、先列重點。
- 需要資料時先用 list_* 工具查詢，不要猜 ID。
- 新增或修改任務只能用 propose_* 工具「提出」，使用者確認後才會生效；提出後告訴使用者請按確認。
- 做摘要或風險分析時，特別指出逾期、高優先未開始、工作量過重的成員。`;

export type ChatMessage = { role: "user" | "assistant"; content: string };

export async function runAgent(history: ChatMessage[], projectId?: string) {
  const proposed: { id: string; summary: string }[] = [];
  const json = (v: unknown) => JSON.stringify(v);

  const tools = [
    betaZodTool({
      name: "list_projects",
      description: "列出所有專案（id、名稱、描述、任務數）",
      inputSchema: z.object({}),
      run: async () =>
        json(await db.project.findMany({ include: { _count: { select: { tasks: true } } } })),
    }),
    betaZodTool({
      name: "list_members",
      description: "列出所有成員（id、名稱）",
      inputSchema: z.object({}),
      run: async () => json(await db.member.findMany({ select: { id: true, name: true } })),
    }),
    betaZodTool({
      name: "list_tasks",
      description: "列出某專案的任務，可依狀態篩選。回傳含負責人、截止日、優先級。",
      inputSchema: z.object({
        projectId: z.string(),
        status: z.enum(["todo", "in_progress", "done"]).optional(),
      }),
      run: async ({ projectId, status }) =>
        json(
          await db.task.findMany({
            where: { projectId, ...(status ? { status } : {}) },
            include: { assignee: { select: { name: true } } },
          }),
        ),
    }),
    betaZodTool({
      name: "propose_create_task",
      description: "提出新增任務（需使用者確認後才會建立）",
      inputSchema: CreateTaskInput,
      run: async (input) => {
        const a = await proposeAction("create_task", input, `新增任務「${input.title}」`);
        proposed.push({ id: a.id, summary: a.summary });
        return `已提出，等待使用者確認（action ${a.id}）`;
      },
    }),
    betaZodTool({
      name: "propose_update_task",
      description: "提出修改任務（狀態、優先級、負責人、截止日…），需使用者確認",
      inputSchema: UpdateTaskInput,
      run: async (input) => {
        const task = await db.task.findUnique({ where: { id: input.taskId } });
        if (!task) return "找不到此任務 ID";
        const changes = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "taskId"));
        const a = await proposeAction("update_task", input, `修改任務「${task.title}」：${json(changes)}`);
        proposed.push({ id: a.id, summary: a.summary });
        return `已提出，等待使用者確認（action ${a.id}）`;
      },
    }),
  ];

  const system = projectId ? `${SYSTEM}\n使用者目前在專案 ${projectId} 的頁面。` : SYSTEM;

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
