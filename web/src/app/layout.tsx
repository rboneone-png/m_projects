import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import { countUnread } from "@/lib/notificationQueries";
import { countMyOverdue } from "@/lib/myOverdue";
import { isAdmin } from "@/lib/admin";
import { perfRole } from "@/lib/perf";
import Shortcuts from "@/components/Shortcuts";
import SidebarProjects from "@/components/SidebarProjects";
import SidebarMech from "@/components/SidebarMech";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = { title: "機構研發平台", description: "專案管理 + AI Agent" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const overdueCount = user ? await countMyOverdue(user.id) : 0;
  return (
    <html lang="zh-Hant" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}` }} />
      </head>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased md:flex">
        {/* 電腦寬度：固定在左側的功能選單；手機寬度：維持頂端橫列 */}
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 md:flex-nowrap border-b bg-white px-4 py-3 sm:px-6 md:sticky md:top-0 md:h-screen md:w-48 md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-6 md:overflow-y-auto md:border-b-0 md:border-r md:px-4 md:py-5">
          {user ? (
            <>
              {/* 電腦寬度：標題不可點，首頁入口改成下方「我的專案」項目；手機沒空間放，標題維持連結 */}
              <span className="hidden shrink-0 font-semibold md:inline">機構研發平台</span>
              <Link href="/" className="shrink-0 text-xs font-semibold sm:text-base md:hidden">機構研發平台</Link>
            </>
          ) : (
            <Link href="/" className="shrink-0 font-semibold">機構研發平台</Link>
          )}
          {/* 手機寬度間距縮小，連結多了也不會撐出橫向捲動 */}
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4 md:basis-auto md:flex-1 md:flex-nowrap md:flex-col md:items-stretch md:gap-3">
            <div className="md:order-last md:mt-2"><ThemeToggle /></div>
          {user && (
            <>
              <Link href="/my-tasks" className="whitespace-nowrap text-sm hover:underline">
                我的任務
                {overdueCount > 0 && (
                  <span data-testid="overdue-badge" title="逾期的任務數" className="ml-1 rounded-full bg-red-600 px-1.5 text-xs text-white">{overdueCount}</span>
                )}
              </Link>
              <NotificationBell initial={await countUnread(user.id)} />
              <SidebarProjects />
              <SidebarMech />
              <Link href="/tools" className="whitespace-nowrap text-sm hover:underline">工具</Link>
              {(await perfRole(user)) && <Link href="/perf" className="whitespace-nowrap text-sm hover:underline">績效管理</Link>}
              {(await isAdmin(user)) && (
                <Link href="/admin/users" className="whitespace-nowrap text-sm hover:underline">管理</Link>
              )}
              <Link href="/search" aria-label="搜尋" title="搜尋" className="text-sm hover:underline">🔍<span className="hidden md:inline"> 搜尋</span></Link>
              <Link href="/settings" className="max-w-24 truncate text-sm hover:underline sm:max-w-none" title="帳號設定">{user.name}</Link>
              <div className="md:mt-auto md:flex md:flex-col md:gap-3"><LogoutButton /></div>
            </>
          )}
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 sm:p-6">{children}</main>
        {user && <Shortcuts />}
      </body>
    </html>
  );
}
