import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isGoogleEnabled } from "@/lib/google";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import AccountSettings from "@/components/AccountSettings";

export const dynamic = "force-dynamic";
export const metadata = { title: "帳號設定" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  const [row, google] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true, emailNotifications: true } }),
    db.oAuthAccount.findFirst({ where: { userId: user.id, provider: "google" }, select: { email: true } }),
  ]);
  return (
    <>
      {(await isAdmin(user)) && (
        <div className="mx-auto mb-4 max-w-xl rounded-lg border bg-white p-4 text-sm">
          你是網站管理者：
          <Link href="/admin/users" className="font-medium underline">使用者與邀請</Link>
          、
          <Link href="/admin/ai" className="font-medium underline">AI 使用管理</Link>
        </div>
      )}
      <AccountSettings
        user={user}
        hasPassword={!!row.passwordHash}
        emailNotifications={row.emailNotifications}
        google={google}
        googleEnabled={isGoogleEnabled()}
        googleStatus={(await searchParams).google ?? null}
      />
    </>
  );
}
