import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { listConversations } from "@/lib/conversations";

// GET /api/conversations?projectId=xxx → 自己在此專案的對話列表
export const GET = withUser(async (user, req) => {
  const projectId = new URL(req.url).searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId 必填" }, { status: 400 });
  return NextResponse.json(await listConversations(user.id, projectId));
});
