import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import DashboardView from "@/components/views/DashboardView";

export const dynamic = "force-dynamic";
export const metadata = { title: "專案儀表板 · M Projects" };

export default async function DashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!(await getRole(user.id, id))) notFound(); // 非成員看不到
  const project = await db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
  return <DashboardView scope={{ ids: [id], project }} />;
}
