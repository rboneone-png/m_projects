import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { myProjectIds } from "@/lib/myProjects";
import DashboardView from "@/components/views/DashboardView";

export const dynamic = "force-dynamic";
export const metadata = { title: "儀表板 · M Projects" };

export default async function AllDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <DashboardView scope={{ ids: await myProjectIds(user.id) }} />;
}
