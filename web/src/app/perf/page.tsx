import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isMgr, perfRole } from "@/lib/perf";
import PerfNav from "@/components/perf/PerfNav";
import PerfHome from "@/components/perf/PerfHome";

export const dynamic = "force-dynamic";
export const metadata = { title: "績效管理 · M Projects" };

export default async function PerfPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/perf");
  const role = await perfRole(user);
  if (!role) notFound(); // 沒有權限＝當作沒有這個頁面
  const mgr = isMgr(role);
  const [templates, people] = mgr
    ? await Promise.all([db.perfTemplate.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } }), db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })])
    : [[], []];
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PerfNav current="reviews" manager={mgr} admin={role === "admin"} />
      <PerfHome manager={mgr} templates={templates} people={people} />
    </div>
  );
}
