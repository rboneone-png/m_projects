import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "O型環設計 · M Projects" };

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
      <p className="text-xs text-slate-500">設計存檔存在各自瀏覽器中，不會分享給其他成員；需要分享時請下載 PDF 報告。</p>
    </div>
  );
}
