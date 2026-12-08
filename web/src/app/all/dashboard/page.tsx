import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { allScope } from "@/lib/myProjects";
import ProjectScopeSelect from "@/components/ProjectScopeSelect";
import DashboardView from "@/components/views/DashboardView";

export const dynamic = "force-dynamic";
export const metadata = { title: "儀表板 · M Projects" };

export default async function AllDashboardPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { ids, projects, selected } = await allScope(user.id, (await searchParams).project);
  return <DashboardView scope={{ ids }} filter={<ProjectScopeSelect projects={projects} selected={selected} />} />;
}
