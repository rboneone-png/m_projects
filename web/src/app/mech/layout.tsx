import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import MechNav from "@/components/mech/MechNav";

export const dynamic = "force-dynamic";

export default async function MechLayout({ children }: { children: React.ReactNode }) {
  if (!(await getCurrentUser())) redirect("/login");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">機構件專案看板 <span className="text-xs font-normal text-slate-500">關卡管控</span></h1>
      {/* 電腦寬度：分頁放左側；手機寬度：維持在標題下方橫排 */}
      <div className="space-y-4 md:flex md:items-start md:gap-6 md:space-y-0">
        <MechNav />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
