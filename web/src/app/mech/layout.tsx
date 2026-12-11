import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import MechNav from "@/components/mech/MechNav";

export const dynamic = "force-dynamic";

export default async function MechLayout({ children }: { children: React.ReactNode }) {
  if (!(await getCurrentUser())) redirect("/login");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">機構專案看板 <span className="text-xs font-normal text-slate-500">關卡管控</span></h1>
      {/* 電腦寬度：分頁收在最左側選單的「機構專案」底下；手機寬度：在標題下方橫排 */}
      <MechNav />
      {children}
    </div>
  );
}
