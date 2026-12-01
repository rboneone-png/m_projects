import { NextResponse } from "next/server";
import { buildSystemPrompt, describeError, streamAgent, type AgentEvent, type ChatMessage } from "@/lib/agent/agent";
import { readJson, withUser } from "@/lib/api";

export const maxDuration = 300;

const isChat = (v: unknown): v is ChatMessage[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");

/**
 * 回傳 NDJSON 串流（Content-Type: application/x-ndjson），每行一個 AgentEvent。
 * 驗證與權限錯誤在串流開始前處理，仍回一般 JSON 與狀態碼。
 */
export const POST = withUser(async (user, req) => {
  const { messages, projectId } = await readJson(req);
  if (!isChat(messages)) return NextResponse.json({ error: "messages 格式不正確" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "請在 web/.env 設定 ANTHROPIC_API_KEY" }, { status: 500 });

  // 權限檢查（非成員 → 404）在這裡丟出，由 withUser 轉狀態碼
  const system = await buildSystemPrompt(user, typeof projectId === "string" ? projectId : undefined);

  const encoder = new TextEncoder();
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort()); // 使用者關掉連線就停止呼叫 Claude

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        if (abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          abort.abort(); // 前端已斷線
        }
      };
      try {
        await streamAgent({ user, system, history: messages, emit, signal: abort.signal });
        emit({ type: "done" });
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error(err);
          emit({ type: "error", error: describeError(err) });
        }
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", // 關掉 nginx 等反向代理的緩衝
    },
  });
});
