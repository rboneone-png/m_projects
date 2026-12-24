import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "O型環設計 · 機構研發平台" };

export default async function OringToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/oring");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">O型環設計</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href="/tools/oring/app" target="_blank" rel="noopener" className="hover:underline">在新分頁開啟 ↗</a>
        </div>
      </div>
      <iframe
        src="/tools/oring/app"
        title="O型環設計"
        className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white"
      />
      <p className="text-xs text-slate-500">設計存檔存在平台上：存到專案的設計，該專案成員都看得到（檢視者只能看）；選「只有我」只有自己看得到。</p>
    </div>
  );
}
