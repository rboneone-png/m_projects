import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { CAD2D_URL } from "@/lib/cad2d";

export const dynamic = "force-dynamic";
export const metadata = { title: "2D CAD · 機構研發平台" };

// 2D CAD 是獨立部署在 GitHub Pages 的網頁（繪圖全在瀏覽器執行，不經過本平台伺服器），這裡用 iframe 嵌入
export default async function Cad2dToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/cad-2d");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">2D CAD</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href={CAD2D_URL} target="_blank" rel="noopener" className="hover:underline">在新分頁開啟（較大的操作空間）↗</a>
        </div>
      </div>
      <iframe src={CAD2D_URL} title="2D CAD" className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white" allow="clipboard-read; clipboard-write; fullscreen" />
      <p className="text-xs text-slate-500">這個工具由外部網頁提供（需要網路）；繪圖與檔案只在你的瀏覽器內處理，不會上傳到本平台。</p>
    </div>
  );
}
