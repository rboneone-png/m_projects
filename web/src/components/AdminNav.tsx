import Link from "next/link";

/** 管理頁的分頁連結 */
export default function AdminNav({ current }: { current: "users" | "ai" | "status" }) {
  const tab = (key: "users" | "ai" | "status", href: string, label: string) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={`rounded-full px-3 py-1 text-sm ${current === key ? "bg-slate-900 text-white" : "border bg-white hover:bg-slate-50"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label="管理">
      <Link href="/" className="mr-2 text-sm text-slate-500 hover:underline">← 首頁</Link>
      {tab("users", "/admin/users", "使用者與邀請")}
      {tab("ai", "/admin/ai", "AI 使用")}
      {tab("status", "/admin/status", "系統狀態")}
    </nav>
  );
}
