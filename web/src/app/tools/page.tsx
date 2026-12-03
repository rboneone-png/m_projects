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

export default async function ToolsPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/tools");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">工具</h1>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((t) => (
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
