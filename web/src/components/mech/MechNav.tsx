"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const MECH_TABS = [
  { href: "/mech", label: "看板" },
  { href: "/mech/overview", label: "總覽" },
  { href: "/mech/gantt", label: "甘特圖" },
  { href: "/mech/changes", label: "變更申請" },
  { href: "/mech/workload", label: "人力負荷" },
  { href: "/mech/rfq", label: "RFQ評估" },
  { href: "/mech/data", label: "匯入匯出" },
  { href: "/mech/settings", label: "設定" },
];

/** 目前網址是否在這個分頁（看板是 /mech 與它底下沒有專屬分頁的路徑，例如案件詳情） */
export function mechTabActive(pathname: string, href: string) {
  return href === "/mech" ? pathname === "/mech" || (pathname.startsWith("/mech/") && !MECH_TABS.some((x) => x.href !== "/mech" && pathname.startsWith(x.href))) : pathname.startsWith(href);
}

export default function MechNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="機構專案選單" className="flex flex-wrap gap-1 text-sm print:hidden md:hidden">
      {MECH_TABS.map((t) => {
        const on = mechTabActive(pathname, t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`rounded px-3 py-1.5 ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
