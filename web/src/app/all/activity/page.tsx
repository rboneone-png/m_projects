import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { allScope } from "@/lib/myProjects";
import ProjectScopeSelect from "@/components/ProjectScopeSelect";
import ActivityView from "@/components/views/ActivityView";

export const dynamic = "force-dynamic";
export const metadata = { title: "動態 · M Projects" };

export default async function AllActivityPage({ searchParams }: { searchParams: Promise<{ before?: string; kind?: string; actor?: string; project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  const { ids, projects, selected } = await allScope(user.id, sp.project);
  return <ActivityView scope={{ ids }} sp={sp} filter={<ProjectScopeSelect projects={projects} selected={selected} />} />;
}
