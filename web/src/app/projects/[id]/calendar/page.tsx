import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import CalendarView from "@/components/views/CalendarView";

export const dynamic = "force-dynamic";
export const metadata = { title: "行事曆 · M Projects" };

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; mine?: string; hideDone?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!(await getRole(user.id, id))) notFound(); // 非成員看不到
  const project = await db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
  return <CalendarView scope={{ ids: [id], project }} userId={user.id} sp={await searchParams} />;
}
