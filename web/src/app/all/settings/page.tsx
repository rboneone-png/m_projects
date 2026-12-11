import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import IndustrySettings from "@/components/IndustrySettings";

export const dynamic = "force-dynamic";
export const metadata = { title: "設定 · M Projects" };

export default async function AllSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/all/settings");
  const [list, counts] = await Promise.all([
    db.industry.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.project.groupBy({ by: ["industry"], _count: { _all: true } }),
  ]);
  const rows = list.map((i) => ({ id: i.id, name: i.name, used: counts.find((c) => c.industry === i.name)?._count._all ?? 0 }));
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">🛠️ 設定</h1>
      <IndustrySettings rows={rows} canEdit={await isAdmin(user)} />
    </div>
  );
}
