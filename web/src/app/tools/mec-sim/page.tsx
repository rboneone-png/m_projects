import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { MEC_SIM_URL } from "@/lib/mecSim";

export const dynamic = "force-dynamic";
export const metadata = { title: "應力應變模擬 · M Projects" };

// MecSim 是獨立部署在 GitHub Pages 的網頁（計算全在瀏覽器執行，不經過本平台伺服器），這裡用 iframe 嵌入
export default async function MecSimToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/mec-sim");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">應力應變模擬</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href={MEC_SIM_URL} target="_blank" rel="noopener" className="hover:underline">在新分頁開啟（較大的操作空間）↗</a>
        </div>
      </div>
      <iframe src={MEC_SIM_URL} title="應力應變模擬" className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white" allow="clipboard-write; fullscreen" />
      <p className="text-xs text-slate-500">這個工具由外部網頁提供（需要網路）；STEP 檔與分析都只在你的瀏覽器內處理，不會上傳到本平台。</p>
    </div>
  );
}
