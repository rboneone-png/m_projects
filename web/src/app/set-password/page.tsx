import type { Metadata } from "next";
import Link from "next/link";
import { peekToken } from "@/lib/emailTokens";
import SetPasswordForm from "@/components/SetPasswordForm";

export const dynamic = "force-dynamic";
// 網址含 token：不要透過 Referer 傳給其他網站
export const metadata: Metadata = { title: "設定密碼", referrer: "no-referrer" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const info = await peekToken(token);

  if (!info || info.type === "change_email")
    return (
      <div className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">連結無效</h1>
        <p className="text-sm text-slate-600">這個連結已使用過、已過期或不正確。</p>
        <div className="flex justify-between text-sm">
          <Link href="/register" className="underline">重新註冊</Link>
          <Link href="/forgot" className="underline">重設密碼</Link>
        </div>
      </div>
    );

  return <SetPasswordForm token={token} type={info.type} email={info.email} name={info.name} />;
}
