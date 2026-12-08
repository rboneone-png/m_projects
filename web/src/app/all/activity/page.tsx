import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { myProjectIds } from "@/lib/myProjects";
import ActivityView from "@/components/views/ActivityView";

export const dynamic = "force-dynamic";
export const metadata = { title: "動態 · M Projects" };

export default async function AllActivityPage({ searchParams }: { searchParams: Promise<{ before?: string; kind?: string; actor?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <ActivityView scope={{ ids: await myProjectIds(user.id) }} sp={await searchParams} />;
}
