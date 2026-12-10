import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { rfqOptions } from "@/lib/rfq";
import RfqApp from "@/components/RfqApp";

export const dynamic = "force-dynamic";
export const metadata = { title: "RFQ評估 · M Projects" };

export default async function RfqPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { projects, mechProjects, people } = await rfqOptions(user);
  return <RfqApp initialKind="" projects={projects} mechProjects={mechProjects} people={people} />;
}
