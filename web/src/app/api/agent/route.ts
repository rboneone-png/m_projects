import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { runAgent, type ChatMessage } from "@/lib/agent/agent";
import { readJson, withUser } from "@/lib/api";

export const maxDuration = 120;

const isChat = (v: unknown): v is ChatMessage[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");

export const POST = withUser(async (user, req) => {
  const { messages, projectId } = await readJson(req);
  if (!isChat(messages)) return NextResponse.json({ error: "messages 格式不正確" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "請在 web/.env 設定 ANTHROPIC_API_KEY" }, { status: 500 });

  try {
    return NextResponse.json(
      await runAgent(user, messages, typeof projectId === "string" ? projectId : undefined),
    );
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ error: "ANTHROPIC_API_KEY 無效" }, { status: 500 });
    if (err instanceof Anthropic.RateLimitError)
      return NextResponse.json({ error: "請求太頻繁，請稍後再試" }, { status: 429 });
    if (err instanceof Anthropic.APIError)
      return NextResponse.json({ error: `Claude API 錯誤（${err.status}）` }, { status: 502 });
    throw err; // PermissionError 由 withUser 處理
  }
});
