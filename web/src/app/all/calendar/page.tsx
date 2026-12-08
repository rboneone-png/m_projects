import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { myProjectIds } from "@/lib/myProjects";
import CalendarView from "@/components/views/CalendarView";

export const dynamic = "force-dynamic";
export const metadata = { title: "行事曆 · M Projects" };

export default async function AllCalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; mine?: string; hideDone?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <CalendarView scope={{ ids: await myProjectIds(user.id) }} userId={user.id} sp={await searchParams} />;
}
