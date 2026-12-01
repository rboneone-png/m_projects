import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "M Projects", description: "專案管理 + AI Agent" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b bg-white px-6 py-3">
          <Link href="/" className="font-semibold">M Projects</Link>
        </header>
        <main className="p-6">{children}</main>
      </body>
    </html>
  );
}
