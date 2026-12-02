import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canEdit, getRole } from "@/lib/permissions";
import ImportTasks from "@/components/ImportTasks";

export const dynamic = "force-dynamic";
export const metadata = { title: "匯入任務 · M Projects" };

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const role = await getRole(user.id, id);
  if (!role || !canEdit(role)) notFound(); // 非成員與檢視者都看不到
  const [project, members] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } }),
    db.projectMember.findMany({ where: { projectId: id }, include: { user: { select: { id: true, name: true } } } }),
  ]);
  return <ImportTasks projectId={project.id} projectName={project.name} members={members.map((m) => m.user)} />;
}
