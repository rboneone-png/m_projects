import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { sendMail } from "@/lib/mail";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

// 管理者寄一封測試信給「自己」，用來確認 SMTP 設定。錯誤只回簡短原因（不含帳號密碼）。每小時 5 次
export const POST = withUser(async (user) => {
  await requireAdmin(user);
  const wait = await allowAttempt(`test-mail:${user.id}`, { max: 5, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `測試太頻繁，${waitMessage(wait)}` }, { status: 429 });
  if (!process.env.SMTP_URL && !process.env.MAIL_DEV_OUTBOX) return NextResponse.json({ ok: false, error: "尚未設定 SMTP_URL（selfhost.env）" });
  try {
    await sendMail({ to: user.email, subject: "[M Projects] 測試信", text: "收到這封信代表寄信設定正常。" });
    return NextResponse.json({ ok: true, error: null });
  } catch (e) {
    const err = e as { code?: string; responseCode?: number; message?: string };
    const reason = err.code ? `${err.code}${err.responseCode ? ` (${err.responseCode})` : ""}` : String(err.message ?? "寄信失敗").slice(0, 120);
    return NextResponse.json({ ok: false, error: reason });
  }
});
