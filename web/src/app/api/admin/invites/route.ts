import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { createInviteLink } from "@/lib/emailTokens";

const Body = z
  .object({
    name: z.string().trim().min(1, "請填寫姓名").max(100, "姓名最多 100 字"),
    email: z.string().trim().toLowerCase().max(254).regex(/^\S+@\S+\.\S+$/, "請填寫有效的 Email"),
  })
  .strict();

// 管理者邀請新使用者：產生設定密碼的一次性連結（3 天內有效），由管理者自己傳給對方；不需要寄信
export const POST = withUser(async (user, req) => {
  await requireAdmin(user);
  const { name, email } = Body.parse(await readJson(req));
  if (await db.user.findUnique({ where: { email }, select: { id: true } }))
    return NextResponse.json({ error: "這個 Email 已經有帳號了。要幫他重設密碼的話，請在使用者列表按「產生重設連結」" }, { status: 409 });
  const { link, expiresAt } = await createInviteLink(email, name);
  return NextResponse.json({ link, expiresAt: expiresAt.toISOString(), name, email });
});
