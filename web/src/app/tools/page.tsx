import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "工具 · M Projects" };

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
];

export default async function ToolsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!(await getCurrentUser())) redirect("/login?next=/tools");
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const tools = TOOLS.filter((t) => !q || `${t.name} ${t.desc}`.toLowerCase().includes(q));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">工具</h1>
      <form action="/tools" role="search" className="flex gap-2 text-sm">
        <input name="q" type="search" aria-label="搜尋工具" defaultValue={q} placeholder="搜尋工具" className="min-w-0 flex-1 rounded border bg-white px-2 py-1.5 sm:max-w-xs" />
        <button className="rounded border bg-white px-3 py-1.5">搜尋</button>
      </form>
      {tools.length === 0 && <p className="text-sm text-slate-500" data-testid="no-tools">沒有符合的工具</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block rounded border bg-white p-4 hover:shadow">
              <div className="font-semibold">{t.name}</div>
              <div className="mt-1 text-sm text-slate-600">{t.desc}</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
