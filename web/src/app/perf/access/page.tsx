import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { perfRole } from "@/lib/perf";
import PerfNav from "@/components/perf/PerfNav";
import PerfAccess from "@/components/perf/PerfAccess";

export const dynamic = "force-dynamic";
export const metadata = { title: "權限 · 績效管理" };

export default async function PerfAccessPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/perf/access");
  if ((await perfRole(user)) !== "admin") notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PerfNav current="access" manager admin />
      <PerfAccess />
    </div>
  );
}
