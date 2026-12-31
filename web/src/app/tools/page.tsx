import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LAUNCHERS } from "@/lib/launchers";

export const dynamic = "force-dynamic";
export const metadata = { title: "工具 · 機構研發平台" };

/** 工程工具：平台成員（已登入）都可以使用 */
const TOOLS = [
  {
    href: "/tools/oring",
    name: "O型環設計",
    desc: "溝槽設計、反推 O 型環、AS568／JIS 尺寸表、材質、熱膨脹、預壓量公差與 PDF 報告",
  },
  {
    href: "/tools/spring",
    name: "彈簧計算",
    desc: "壓縮／扭力／拉伸彈簧計算、強度與疲勞壽命、鬆弛估算、工程圖、3D 模型與 STEP 匯出",
  },
  {
    href: "/tools/assembly",
    name: "3D 零件組裝",
    desc: "匯入 STEP 零件在瀏覽器內組裝：貼合、量測、剖面、干涉檢查、組裝步驟動畫、零件清單（CSV）與 STEP 匯出",
  },
  {
    href: "/tools/cpk",
    name: "CPK 常態分析",
    desc: "貼上量測數據或開啟 Excel／CSV，算 Cp、Cpk、Pp、Ppk、不良率 PPM；直方圖、常態性檢定、管制圖、一頁式報告",
  },
  {
    href: "/tools/mec-sim",
    name: "應力應變模擬",
    desc: "匯入 STEP 組合件，做 3D 有限元素分析：線性／彈塑性、接觸、插入／拔出力、熱流與熱應力、PDF 報告",
  },
  {
    href: "/tools/cad-2d",
    name: "2D CAD",
    desc: "網頁版 2D 繪圖工具：直接在瀏覽器畫圖、編輯與輸出",
  },
];

export default async function ToolsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!(await getCurrentUser())) redirect("/login?next=/tools");
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const tools = TOOLS.filter((t) => !q || `${t.name} ${t.desc}`.toLowerCase().includes(q));
  const launchers = LAUNCHERS.filter((l) => !q || `${l.name} ${l.desc}`.toLowerCase().includes(q));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">工具</h1>
      <form action="/tools" role="search" className="flex gap-2 text-sm">
        <input name="q" type="search" aria-label="搜尋工具" defaultValue={q} placeholder="搜尋工具" className="min-w-0 flex-1 rounded border bg-white px-2 py-1.5 sm:max-w-xs" />
        <button className="rounded border bg-white px-3 py-1.5">搜尋</button>
      </form>
      {tools.length + launchers.length === 0 && <p className="text-sm text-slate-500" data-testid="no-tools">沒有符合的工具</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block rounded border bg-white p-4 hover:shadow">
              <div className="font-semibold">{t.name}</div>
              <div className="mt-1 text-sm text-slate-600">{t.desc}</div>
            </Link>
          </li>
        ))}
        {launchers.map((l) => (
          <li key={l.id} className="rounded border bg-white p-4" data-testid="launcher" data-launcher={l.id}>
            <div className="font-semibold">{l.name} <span className="rounded bg-amber-50 px-1.5 text-xs font-normal text-amber-700">本機程式</span></div>
            <div className="mt-1 text-sm text-slate-600">{l.desc}</div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {/* 自訂網址協定：Windows 會交給使用者電腦上註冊的程式；第一次瀏覽器會問「要開啟嗎」，可勾選「一律允許」 */}
              <a href={`${l.scheme}:run`} className="rounded bg-slate-900 px-3 py-1.5 text-white">▶ 啟動</a>
              <a href={`/tools/launcher/${l.id}`} className="text-blue-600 hover:underline">第一次使用：下載設定檔（.reg）</a>
            </div>
            <p className="mt-2 text-xs text-slate-500">在要執行的那台 Windows 電腦上，先下載並雙擊設定檔、按「是」（只寫入目前使用者，一次就好）。之後按「啟動」就會啟動（.bat 直接執行、.html 用預設瀏覽器開啟）<code className="break-all">{l.path}</code>。</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
