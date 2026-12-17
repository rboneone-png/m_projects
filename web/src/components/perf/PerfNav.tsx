import Link from "next/link";

/** 績效管理的分頁連結（依權限顯示） */
export default function PerfNav({ current, manager, admin }: { current: "reviews" | "templates" | "access"; manager: boolean; admin: boolean }) {
  const tab = (key: string, href: string, label: string) => (
    <Link href={href} aria-current={current === key ? "page" : undefined} className={`rounded-full px-3 py-1 text-sm ${current === key ? "bg-slate-900 text-white" : "border bg-white hover:bg-slate-50"}`}>
      {label}
    </Link>
  );
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label="績效管理">
      <h1 className="mr-2 text-xl font-bold">📋 績效管理</h1>
      {tab("reviews", "/perf", "評核")}
      {manager && tab("templates", "/perf/templates", "評核項目")}
      {admin && tab("access", "/perf/access", "權限")}
    </nav>
  );
}
