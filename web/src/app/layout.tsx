import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import { countUnread } from "@/lib/notificationQueries";
import "./globals.css";

export const metadata: Metadata = { title: "M Projects", description: "專案管理 + AI Agent" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="zh-Hant">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="flex items-center justify-between border-b bg-white px-6 py-3">
          <Link href="/" className="font-semibold">M Projects</Link>
          {user && (
            <div className="flex items-center gap-4">
              <Link href="/my-tasks" className="text-sm hover:underline">我的任務</Link>
              <NotificationBell initial={await countUnread(user.id)} />
              <Link href="/settings" className="text-sm hover:underline" title="帳號設定">{user.name}</Link>
              <LogoutButton />
            </div>
          )}
        </header>
        <main className="p-6">{children}</main>
      </body>
    </html>
  );
}
