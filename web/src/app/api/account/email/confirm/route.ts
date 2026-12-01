import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { readJson, str } from "@/lib/api";
import { consumeToken, notifyEmailChanged } from "@/lib/emailTokens";
import { reset } from "@/lib/rateLimit";

class ConfirmError extends Error {}

/**
 * 確認變更 Email（點新信箱的連結後按確認）。
 * 不要求登入：連結可能在另一台裝置打開；token 本身證明收得到新信箱，且申請時已驗證過密碼。
 */
export async function POST(req: Request) {
  const token = str((await readJson(req)).token);
  if (!token) return NextResponse.json({ error: "連結無效" }, { status: 400 });

  try {
    const { oldEmail, newEmail } = await db.$transaction(async (tx) => {
      const t = await consumeToken(tx, token);
      if (!t || t.type !== "change_email" || !t.userId) throw new ConfirmError("連結無效、已使用過或已過期，請重新申請");
      const u = await tx.user.findUnique({ where: { id: t.userId } });
      if (!u) throw new ConfirmError("帳號不存在");
      try {
        await tx.user.update({ where: { id: u.id }, data: { email: t.email } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
          throw new ConfirmError("這個 Email 已被其他帳號使用");
        throw e;
      }
      // 寄到舊信箱的重設連結全部作廢
      await tx.emailToken.deleteMany({ where: { userId: u.id, type: "reset", usedAt: null } });
      return { oldEmail: u.email, newEmail: t.email };
    });

    await reset(`login:account:${oldEmail}`);
    notifyEmailChanged(oldEmail, newEmail);
    return NextResponse.json({ ok: true, email: newEmail });
  } catch (e) {
    if (e instanceof ConfirmError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
