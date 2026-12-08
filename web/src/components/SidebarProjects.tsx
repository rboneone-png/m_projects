"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const KEY = "side-projects-open";

/** 左側選單的「我的專案」：預設收合，展開後列出目前所在專案的功能（原本在專案頁標題旁的按鈕）。手機寬度沒有展開功能，專案頁內仍有原按鈕。 */
export default function SidebarProjects() {
  const pathname = usePathname();
  const pid = /^\/projects\/([^/]+)/.exec(pathname)?.[1] ?? null;
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "1") setOpen(true);
    } catch {
      // 讀不到就維持收合
    }
  }, []);
  useEffect(() => {
    setRole(null);
    if (!pid || !open) return;
    let alive = true;
    fetch(`/api/projects/${pid}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setRole(d?.myRole ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pid, open]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // 存不了也沒關係
    }
  };
  const cls = (href: string) =>
    `rounded px-2 py-1 ${pathname === href ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  const base = pid ? `/projects/${pid}` : "";
  const canEdit = role === "owner" || role === "editor";
  return (
    <div className="hidden flex-col md:flex">
      <div className="flex items-center justify-between gap-1">
        <Link href="/" className="whitespace-nowrap text-sm hover:underline">我的專案</Link>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="side-projects-menu"
          aria-label={open ? "收合我的專案選單" : "展開我的專案選單"}
          title={open ? "收合" : "展開"}
          className="hidden rounded px-1.5 text-xs text-slate-500 hover:bg-slate-100 md:block"
        >
          {open ? "▾" : "▸"}
        </button>
      </div>
      {open && (
        <nav id="side-projects-menu" aria-label="我的專案選單" data-role={role ?? ""} className="mt-1 hidden flex-col gap-0.5 border-l pl-2 text-sm md:flex">
          {!pid ? (
            <p className="px-2 py-1 text-xs text-slate-500">開啟專案後，這裡會列出該專案的功能。</p>
          ) : (
            <>
              <Link href={base} className={cls(base)}>📋 任務</Link>
              <Link href={`${base}/activity`} className={cls(`${base}/activity`)}>📰 動態</Link>
              <Link href={`${base}/calendar`} className={cls(`${base}/calendar`)}>🗓️ 行事曆</Link>
              <Link href={`${base}/dashboard`} className={cls(`${base}/dashboard`)}>📈 儀表板</Link>
              <Link href={`${base}/reports`} className={cls(`${base}/reports`)}>📊 週報</Link>
              <a href={`/api/projects/${pid}/export?format=csv`} className={cls("")}>⬇️ 匯出 CSV</a>
              {canEdit && <Link href={`${base}/import`} className={cls(`${base}/import`)}>⬆️ 匯入 CSV</Link>}
              <a href={`/api/projects/${pid}/export?format=md`} className={cls("")}>📝 匯出 Markdown</a>
              <a href={`/api/projects/${pid}/export?format=json`} className={cls("")}>💾 備份 JSON</a>
              {role === "owner" && <Link href={`${base}/settings`} className={cls(`${base}/settings`)}>⚙️ 設定</Link>}
            </>
          )}
        </nav>
      )}
    </div>
  );
}
