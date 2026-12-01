import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildSystemPrompt, describeError, streamAgent } from "@/lib/agent/agent";
import { emptyReply, MAX_MESSAGE_LENGTH, reduceReply, type AgentEvent } from "@/lib/agent/events";
import { addMessage, createConversation, getOwnConversation, loadHistory } from "@/lib/conversations";
import { maybeSummarize } from "@/lib/agent/summary";
import { readJson, str, withUser } from "@/lib/api";
import { consumeAiRequest } from "@/lib/aiQuota";

export const maxDuration = 300;

/**
 * body: { projectId, message, conversationId? }
 * 前端只送「這次的新訊息」，歷史由伺服器從資料庫讀取（避免偽造 AI 回覆）。
 * 回傳 NDJSON 串流（每行一個 AgentEvent）；驗證與權限錯誤在串流開始前回一般 JSON。
 */
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const projectId = str(body.projectId);
  const message = str(body.message);
  const conversationId = str(body.conversationId);

  if (!projectId) return NextResponse.json({ error: "projectId 必填" }, { status: 400 });
  if (!message) return NextResponse.json({ error: "訊息不能是空的" }, { status: 400 });
  if (message.length > MAX_MESSAGE_LENGTH)
    return NextResponse.json({ error: `訊息最多 ${MAX_MESSAGE_LENGTH} 字` }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "請在 web/.env 設定 ANTHROPIC_API_KEY" }, { status: 500 });

  // 權限檢查（非成員 → 404）在這裡丟出，由 withUser 轉狀態碼
  const system = await buildSystemPrompt(user, projectId);
  // AI 使用權限與每日次數（管理者設定）：未開放 403、今天用完 429；通過就計 1 次
  await consumeAiRequest(user);
  let conversation;
  if (conversationId) {
    conversation = await getOwnConversation(user.id, conversationId);
    if (conversation.projectId !== projectId)
      return NextResponse.json({ error: "對話不屬於此專案" }, { status: 400 });
  } else {
    conversation = await createConversation(user.id, projectId, message);
  }

  await addMessage(conversation.id, "user", message);
  const history = await loadHistory(conversation.id);

  // 回覆完成並保存後，在背景檢查是否需要摘要（不讓使用者多等）
  let markDone!: () => void;
  const streamDone = new Promise<void>((r) => (markDone = r));
  after(async () => {
    await streamDone;
    await maybeSummarize(conversation.id);
  });

  const encoder = new TextEncoder();
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort()); // 使用者關掉連線就停止呼叫 Claude

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let reply = emptyReply();
      const proposalIds: string[] = [];
      const send = (e: AgentEvent) => {
        if (abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          abort.abort(); // 前端已斷線
        }
      };
      // 送給前端的同時記錄回覆內容，結束時存進資料庫
      const emit = (e: AgentEvent) => {
        reply = reduceReply(reply, e);
        if (e.type === "proposal") proposalIds.push(e.id);
        send(e);
      };

      send({ type: "conversation", id: conversation.id, title: conversation.title });
      try {
        await streamAgent({ user, system, history, emit, signal: abort.signal });
        send({ type: "done" });
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error(err);
          send({ type: "error", error: describeError(err) });
        }
      } finally {
        // 被中止或出錯也保存已產生的部分，下次對話模型才知道說過什麼
        let text = reply.text;
        if (abort.signal.aborted && text) text += "（已停止）";
        if (text.trim() || proposalIds.length) {
          try {
            const saved = await addMessage(conversation.id, "assistant", text || "（已提出動作，等待確認）");
            if (proposalIds.length)
              await db.pendingAction.updateMany({
                where: { id: { in: proposalIds }, userId: user.id },
                data: { messageId: saved.id },
              });
          } catch (e) {
            console.error("保存 AI 回覆失敗", e);
          }
        }
        try {
          controller.close();
        } catch {}
        markDone();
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
