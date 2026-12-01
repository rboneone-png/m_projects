import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadAdminAi } from "@/lib/aiQuota";
import AdminAi from "@/components/AdminAi";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI 使用管理 · M Projects" };

export default async function AdminAiPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/ai");
  if (!(await isAdmin(user))) notFound(); // 非管理者看不到
  const data = await loadAdminAi();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href="/" className="hover:underline">← 首頁</Link>
      </nav>
      <AdminAi initial={data} />
    </div>
  );
}
