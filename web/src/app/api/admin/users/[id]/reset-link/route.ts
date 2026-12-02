import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { createAdminResetLink } from "@/lib/emailTokens";

type Ctx = { params: Promise<{ id: string }> };

// 管理者幫使用者重設密碼：產生一次性連結（24 小時內有效），自己傳給對方；對方設定新密碼後，其他裝置都會登出
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  await requireAdmin(user);
  const { id } = await params;
  const target = await db.user.findUnique({ where: { id }, select: { id: true, email: true, name: true } });
  if (!target) throw new PermissionError("找不到使用者", 404);
  const { link, expiresAt } = await createAdminResetLink(target);
  return NextResponse.json({ link, expiresAt: expiresAt.toISOString(), name: target.name, email: target.email });
});
