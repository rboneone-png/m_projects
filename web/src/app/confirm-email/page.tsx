import type { Metadata } from "next";
import { peekToken } from "@/lib/emailTokens";
import ConfirmEmailButton from "@/components/ConfirmEmailButton";

export const dynamic = "force-dynamic";
// 網址含 token：不要透過 Referer 傳給其他網站
export const metadata: Metadata = { title: "確認變更 Email", referrer: "no-referrer" };

/** 只顯示、不自動生效：郵件掃描程式可能會預先打開連結，所以要使用者按按鈕確認 */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const info = await peekToken(token);
  const valid = info?.type === "change_email";

  return (
    <div className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6">
      {valid ? (
        <>
          <h1 className="text-xl font-bold">確認變更 Email</h1>
          <p className="text-sm text-slate-600">
            登入 Email 將改為 <span className="font-medium">{info.email}</span>
          </p>
          <ConfirmEmailButton token={token} />
        </>
      ) : (
        <>
          <h1 className="text-xl font-bold">連結無效</h1>
          <p className="text-sm text-slate-600">這個連結已使用過、已過期或不正確，請到帳號設定重新申請。</p>
        </>
      )}
    </div>
  );
}
