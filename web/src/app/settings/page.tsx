import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isGoogleEnabled } from "@/lib/google";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import AccountSettings from "@/components/AccountSettings";
import ApiTokens from "@/components/ApiTokens";
import { listApiTokens } from "@/lib/apiTokens";
import CalendarFeed from "@/components/CalendarFeed";
import NotifyChannels from "@/components/NotifyChannels";
import { listChannels } from "@/lib/channels";
import { appUrl } from "@/lib/mail";
import NotifyPrefs from "@/components/NotifyPrefs";
import { MUTABLE_TYPES } from "@/lib/notifications";
import Devices from "@/components/Devices";
import { currentSessionId } from "@/lib/auth";
import { describeUserAgent } from "@/lib/userAgent";

export const dynamic = "force-dynamic";
export const metadata = { title: "帳號設定" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  const [row, google, tokens, channels, feed, mutes, sessions, currentSession] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true, emailNotifications: true } }),
    db.oAuthAccount.findFirst({ where: { userId: user.id, provider: "google" }, select: { email: true } }),
    listApiTokens(user.id),
    listChannels(user.id),
    db.calendarFeed.findUnique({ where: { userId: user.id }, select: { token: true } }),
    db.notificationMute.findMany({ where: { userId: user.id }, select: { type: true } }),
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, userAgent: true } }),
    currentSessionId(),
  ]);
  let endpoint: string;
  try {
    endpoint = appUrl("/api/mcp");
  } catch {
    endpoint = "<你的網站網址>/api/mcp"; // 沒設定 APP_URL 時
  }
  return (
    <>
      {(await isAdmin(user)) && (
        <div className="mx-auto mb-4 max-w-xl rounded-lg border bg-white p-4 text-sm">
          你是網站管理者：
          <Link href="/admin/users" className="font-medium underline">使用者與邀請</Link>
          、
          <Link href="/admin/ai" className="font-medium underline">AI 使用管理</Link>
          、
          <Link href="/admin/status" className="font-medium underline">系統狀態</Link>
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
      <div className="mx-auto mt-6 max-w-lg">
        <Devices initial={sessions.map((s) => ({ id: s.id, device: describeUserAgent(s.userAgent), createdAt: s.createdAt.toISOString(), current: s.id === currentSession }))} />
      </div>
      <div className="mx-auto mt-6 max-w-lg">
        <NotifyPrefs types={MUTABLE_TYPES} initialMuted={mutes.map((m) => m.type)} />
      </div>
      <div className="mx-auto mt-6 max-w-lg">
        <NotifyChannels initial={channels.map((c) => ({ ...c, lastOkAt: c.lastOkAt?.toISOString() ?? null }))} />
      </div>
      <div className="mx-auto mt-6 max-w-lg">
        <CalendarFeed initialPath={feed ? `/api/calendar/${feed.token}.ics` : null} />
      </div>
      <div className="mx-auto mt-6 max-w-lg">
        <ApiTokens
          initial={tokens.map((t) => ({ ...t, createdAt: t.createdAt.toISOString(), lastUsedAt: t.lastUsedAt?.toISOString() ?? null }))}
          endpoint={endpoint}
        />
      </div>
    </>
  );
}
