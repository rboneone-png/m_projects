import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isMgr, perfRole } from "@/lib/perf";
import PerfNav from "@/components/perf/PerfNav";
import PerfTemplates from "@/components/perf/PerfTemplates";

export const dynamic = "force-dynamic";
export const metadata = { title: "評核項目 · 績效管理" };

export default async function PerfTemplatesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/perf/templates");
  const role = await perfRole(user);
  if (!isMgr(role)) notFound();
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PerfNav current="templates" manager admin={role === "admin"} />
      <PerfTemplates />
    </div>
  );
}
