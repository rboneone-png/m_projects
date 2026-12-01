import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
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
              <span className="text-sm">{user.name}</span>
              <LogoutButton />
            </div>
          )}
        </header>
        <main className="p-6">{children}</main>
      </body>
    </html>
  );
}
