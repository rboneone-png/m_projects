import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import ProjectSettings from "@/components/ProjectSettings";

export const dynamic = "force-dynamic";
export const metadata = { title: "專案設定 · M Projects" };

export default async function ProjectSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if ((await getRole(user.id, id)) !== "owner") notFound(); // 只有擁有者；其他人（含非成員）一律 404

  const [project, tasks, share] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, description: true, industry: true, archivedAt: true, wipLimit: true, color: true } }),
    db.task.count({ where: { projectId: id } }),
    db.shareLink.findUnique({ where: { projectId: id }, select: { token: true } }),
  ]);
  return <ProjectSettings industry={project.industry} industries={(await db.industry.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { name: true } })).map((i) => i.name)} project={{ id: project.id, name: project.name, description: project.description }} archived={!!project.archivedAt} wipLimit={project.wipLimit} color={project.color} taskCount={tasks} sharePath={share ? `/share/${share.token}` : null} />;
}
