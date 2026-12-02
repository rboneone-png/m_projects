import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { revokeApiToken } from "@/lib/apiTokens";

type Ctx = { params: Promise<{ id: string }> };

// 撤銷金鑰：立刻失效
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await revokeApiToken(user.id, (await params).id);
  return NextResponse.json({ ok: true });
});
