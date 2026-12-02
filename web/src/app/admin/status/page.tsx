import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadSystemStatus } from "@/lib/systemStatus";
import AdminNav from "@/components/AdminNav";
import AdminStatus from "@/components/AdminStatus";

export const dynamic = "force-dynamic";
export const metadata = { title: "系統狀態 · M Projects" };

export default async function AdminStatusPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/status");
  if (!(await isAdmin(user))) notFound(); // 非管理者看不到
  const status = await loadSystemStatus();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <AdminNav current="status" />
      <AdminStatus s={status} />
    </div>
  );
}
