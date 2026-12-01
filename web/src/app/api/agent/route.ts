import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { runAgent, type ChatMessage } from "@/lib/agent/agent";

export const maxDuration = 120;

export async function POST(req: Request) {
  const { messages, projectId } = (await req.json()) as { messages: ChatMessage[]; projectId?: string };
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "請在 web/.env 設定 ANTHROPIC_API_KEY" }, { status: 500 });
  try {
    return NextResponse.json(await runAgent(messages, projectId));
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ error: "ANTHROPIC_API_KEY 未設定或無效" }, { status: 500 });
    if (err instanceof Anthropic.RateLimitError)
      return NextResponse.json({ error: "請求太頻繁，請稍後再試" }, { status: 429 });
    if (err instanceof Anthropic.APIError)
      return NextResponse.json({ error: `Claude API 錯誤（${err.status}）` }, { status: 502 });
    console.error(err);
    return NextResponse.json({ error: "AI 助理發生錯誤" }, { status: 500 });
  }
}
