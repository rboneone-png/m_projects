import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "CPK 常態分析 · 機構研發平台" };

// CPK 常態分析網頁版放在 public/cpk（單一 HTML，計算全在瀏覽器內），這裡用 iframe 嵌入同網域頁面
export default async function CpkToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/cpk");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">CPK 常態分析</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href="/cpk/index.html" target="_blank" rel="noopener" className="hover:underline">在新分頁開啟（可列印、存 PDF）↗</a>
        </div>
      </div>
      <iframe src="/cpk/index.html" title="CPK 常態分析" className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white" allow="clipboard-read; clipboard-write; fullscreen" />
      <p className="text-xs text-slate-500">數據只在你的瀏覽器內計算，不會上傳到本平台。</p>
    </div>
  );
}
