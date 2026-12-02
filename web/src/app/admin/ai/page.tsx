import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadAdminAi } from "@/lib/aiQuota";
import AdminAi from "@/components/AdminAi";
import AdminNav from "@/components/AdminNav";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI 使用管理 · M Projects" };

export default async function AdminAiPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/ai");
  if (!(await isAdmin(user))) notFound(); // 非管理者看不到
  const data = await loadAdminAi();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <AdminNav current="ai" />
      <AdminAi initial={data} />
    </div>
  );
}
