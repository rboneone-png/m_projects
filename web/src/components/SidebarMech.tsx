"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MECH_TABS, mechTabActive } from "@/components/mech/MechNav";

const KEY = "side-mech-open";

/** 左側選單的「機構專案」：預設收合，點箭頭展開各分頁；展開狀態記在這台瀏覽器。手機寬度只顯示連結（分頁在頁面內橫排）。 */
export default function SidebarMech() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "1") setOpen(true);
    } catch {
      // 讀不到就維持收合
    }
  }, []);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // 存不了也沒關係
    }
  };
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-1">
        <Link href="/mech" className="whitespace-nowrap text-sm hover:underline">機構專案</Link>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="side-mech-tabs"
          aria-label={open ? "收合機構專案選單" : "展開機構專案選單"}
          title={open ? "收合" : "展開"}
          className="hidden rounded px-1.5 text-xs text-slate-500 hover:bg-slate-100 md:block"
        >
          {open ? "▾" : "▸"}
        </button>
      </div>
      {open && (
        <nav id="side-mech-tabs" aria-label="機構專案選單" className="mt-1 hidden flex-col gap-0.5 border-l pl-2 text-sm md:flex">
          {MECH_TABS.map((t) => {
            const on = mechTabActive(pathname, t.href);
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`rounded px-2 py-1 ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {t.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
