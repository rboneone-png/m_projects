import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import MechNav from "@/components/mech/MechNav";

export const dynamic = "force-dynamic";

export default async function MechLayout({ children }: { children: React.ReactNode }) {
  if (!(await getCurrentUser())) redirect("/login");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h1 className="text-xl font-bold">機構件專案看板 <span className="text-xs font-normal text-slate-500">關卡管控</span></h1>
        <MechNav />
      </div>
      {children}
    </div>
  );
}
