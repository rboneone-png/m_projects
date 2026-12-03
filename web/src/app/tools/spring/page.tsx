import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "彈簧計算 · M Projects" };

// 彈簧計算器網頁版放在 public/spring（含 3D／STEP 用的檔案），這裡用 iframe 嵌入同網域頁面
export default async function SpringToolPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools/spring");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">彈簧計算</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/tools" className="hover:underline">← 工具</Link>
          <a href="/spring/index.html" target="_blank" rel="noopener" className="hover:underline">在新分頁開啟（可列印、存 PDF）↗</a>
        </div>
      </div>
      <iframe src="/spring/index.html" title="彈簧計算器" className="h-[calc(100vh-9rem)] min-h-[600px] w-full rounded border bg-white" allow="clipboard-write; fullscreen" />
    </div>
  );
}
