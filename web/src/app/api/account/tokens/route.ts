import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { createApiToken, listApiTokens, TokenInput } from "@/lib/apiTokens";

// 我的存取金鑰列表（不含金鑰本身）。只接受登入 session，不能用金鑰管理金鑰
export const GET = withUser(async (user) => NextResponse.json({ tokens: await listApiTokens(user.id) }));

// 建立金鑰：{ name, scope: "read"|"write" }；回應裡的 token 只會出現這一次
export const POST = withUser(async (user, req) => {
  const input = TokenInput.parse(await readJson(req));
  return NextResponse.json(await createApiToken(user.id, input));
});
