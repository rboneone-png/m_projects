import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import ActivityView from "@/components/views/ActivityView";

export const dynamic = "force-dynamic";
export const metadata = { title: "專案動態 · M Projects" };

export default async function ActivityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string; kind?: string; actor?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!(await getRole(user.id, id))) notFound(); // 非成員看不到
  const project = await db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
  return <ActivityView scope={{ ids: [id], project }} sp={await searchParams} />;
}
