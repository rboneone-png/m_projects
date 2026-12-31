import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "3D 零件組裝 · 機構研發平台" };

// 3D 零件組裝網頁版放在 public/assembly（STEP 匯入、組裝、干涉檢查，函式庫都放在本站），這裡用 iframe 嵌入同網域頁面
export default async function AssemblyToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/assembly");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">3D 零件組裝</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href="/assembly/index.html" target="_blank" rel="noopener" className="hover:underline">在新分頁開啟（可列印、存 PDF）↗</a>
        </div>
      </div>
      <iframe src="/assembly/index.html" title="3D 零件組裝" className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white" allow="fullscreen" />
      <p className="text-xs text-slate-500">STEP 檔只在你的瀏覽器內處理，不會上傳到本平台。</p>
    </div>
  );
}
