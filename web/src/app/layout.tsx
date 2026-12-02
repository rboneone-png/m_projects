import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import { countUnread } from "@/lib/notificationQueries";
import { isAdmin } from "@/lib/admin";
import Shortcuts from "@/components/Shortcuts";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = { title: "M Projects", description: "專案管理 + AI Agent" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="zh-Hant" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}` }} />
      </head>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="flex items-center justify-between gap-3 border-b bg-white px-4 py-3 sm:px-6">
          <Link href="/" className="shrink-0 font-semibold">M Projects</Link>
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <ThemeToggle />
          {user && (
            <>
              {(await isAdmin(user)) && (
                <Link href="/admin/users" className="hidden whitespace-nowrap text-sm hover:underline sm:inline">管理</Link>
              )}
              <Link href="/search" aria-label="搜尋" title="搜尋" className="text-sm hover:underline">🔍</Link>
              <Link href="/my-tasks" className="whitespace-nowrap text-sm hover:underline">我的任務</Link>
              <NotificationBell initial={await countUnread(user.id)} />
              <Link href="/settings" className="max-w-24 truncate text-sm hover:underline sm:max-w-none" title="帳號設定">{user.name}</Link>
              <LogoutButton />
            </>
          )}
          </div>
        </header>
        <main className="px-4 py-6 sm:p-6">{children}</main>
        {user && <Shortcuts />}
      </body>
    </html>
  );
}
