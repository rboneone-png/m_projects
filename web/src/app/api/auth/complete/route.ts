import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { readJson, str } from "@/lib/api";
import { consumeToken } from "@/lib/emailTokens";
import { reset } from "@/lib/rateLimit";

class CompleteError extends Error {}

/**
 * 點 Email 連結後設定密碼：
 * - signup：建立帳號（密碼只有收得到信的人能設定）
 * - reset：更新密碼，並登出該帳號所有裝置
 * token 只能使用一次；成功後自動登入。
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  const token = str(body.token);
  const password = typeof body.password === "string" ? body.password : "";
  if (!token) return NextResponse.json({ error: "連結無效" }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "密碼至少 8 個字元" }, { status: 400 });
  if (password.length > 200) return NextResponse.json({ error: "密碼最多 200 個字元" }, { status: 400 });

  const passwordHash = await hashPassword(password);
  try {
    const user = await db.$transaction(async (tx) => {
      const t = await consumeToken(tx, token);
      if (!t) throw new CompleteError("連結無效、已使用過或已過期，請重新申請");

      if (t.type === "signup") {
        try {
          return await tx.user.create({ data: { email: t.email, name: t.name ?? t.email, passwordHash } });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
            throw new CompleteError("這個 Email 已經有帳號，請直接登入或使用忘記密碼");
          throw e;
        }
      }

      if (t.type !== "reset") throw new CompleteError("連結無效");
      // 綁定帳號 ID，且 Email 必須沒變過（改過 Email 後，寄到舊信箱的重設連結一律失效）
      const u = t.userId ? await tx.user.findUnique({ where: { id: t.userId } }) : null;
      if (!u || u.email !== t.email) throw new CompleteError("連結無效、已使用過或已過期，請重新申請");
      await tx.session.deleteMany({ where: { userId: u.id } }); // 重設密碼 → 登出所有裝置
      // 同一 Email 其他還沒用的重設連結一併作廢
      await tx.emailToken.deleteMany({ where: { email: t.email, type: "reset", usedAt: null } });
      return tx.user.update({ where: { id: u.id }, data: { passwordHash } });
    });

    await reset(`login:account:${user.email}`); // 重設密碼後解除登入鎖定
    await createSession(user.id);
    return NextResponse.json({ id: user.id, name: user.name, email: user.email });
  } catch (e) {
    if (e instanceof CompleteError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
