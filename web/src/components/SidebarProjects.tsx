"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const ITEMS: { href: string; label: string; file?: boolean }[] = [
  { href: "/all/activity", label: "📰 動態" },
  { href: "/all/calendar", label: "🗓️ 行事曆" },
  { href: "/all/dashboard", label: "📈 儀表板" },
  { href: "/all/reports", label: "📊 週報" },
  { href: "/rfq", label: "🧾 RFQ評估" },
  { href: "/api/export?format=csv", label: "⬇️ 匯出 CSV", file: true },
  { href: "/all/import", label: "⬆️ 匯入 CSV" },
  { href: "/api/export?format=md", label: "📝 匯出 Markdown", file: true },
  { href: "/api/export?format=json", label: "💾 備份 JSON", file: true },
  { href: "/all/settings", label: "🛠️ 設定" },
];

/** 左側選單：「我的專案」與它底下整合所有專案的功能（動態、行事曆、儀表板、週報、匯出入、備份）。手機寬度不顯示。 */
export default function SidebarProjects() {
  const pathname = usePathname();
  const project = useSearchParams().get("project");
  const withProject = (href: string) => (project && pathname.startsWith("/all/") ? `${href}${href.includes("?") ? "&" : "?"}project=${encodeURIComponent(project)}` : href);
  return (
    <div className="hidden flex-col md:flex">
      <Link href="/" className="whitespace-nowrap text-sm hover:underline">我的專案</Link>
      <nav aria-label="所有專案的功能" className="mt-1 flex flex-col gap-0.5 border-l pl-2 text-sm">
        {ITEMS.map((i) => {
          const on = !i.file && pathname.startsWith(i.href);
          const cls = `rounded px-2 py-1 ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`;
          return i.file ? (
            <a key={i.href} href={withProject(i.href)} className={cls}>{i.label}</a>
          ) : (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cls}>{i.label}</Link>
          );
        })}
      </nav>
    </div>
  );
}
