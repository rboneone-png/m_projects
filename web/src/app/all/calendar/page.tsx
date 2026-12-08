import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { allScope } from "@/lib/myProjects";
import ProjectScopeSelect from "@/components/ProjectScopeSelect";
import CalendarView from "@/components/views/CalendarView";

export const dynamic = "force-dynamic";
export const metadata = { title: "行事曆 · M Projects" };

export default async function AllCalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; mine?: string; hideDone?: string; project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  const { ids, projects, selected } = await allScope(user.id, sp.project);
  return <CalendarView scope={{ ids }} userId={user.id} sp={sp} filter={<ProjectScopeSelect projects={projects} selected={selected} />} />;
}
