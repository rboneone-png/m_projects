"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/mech", label: "看板" },
  { href: "/mech/overview", label: "總覽" },
  { href: "/mech/gantt", label: "甘特圖" },
  { href: "/mech/changes", label: "變更申請" },
  { href: "/mech/workload", label: "人力負荷" },
  { href: "/mech/data", label: "匯入匯出" },
  { href: "/mech/settings", label: "設定" },
];

export default function MechNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="機構件選單" className="flex flex-wrap gap-1 text-sm print:hidden md:sticky md:top-4 md:w-32 md:shrink-0 md:flex-col md:flex-nowrap">
      {TABS.map((t) => {
        const on = t.href === "/mech" ? pathname === "/mech" || pathname.startsWith("/mech/") && !TABS.some((x) => x.href !== "/mech" && pathname.startsWith(x.href)) : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`rounded px-3 py-1.5 ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
