import { getCurrentUser } from "@/lib/auth";
import { rfqOptions } from "@/lib/rfq";
import RfqApp from "@/components/RfqApp";

export const metadata = { title: "RFQ評估 · 機構專案" };

export default async function MechRfqPage() {
  const { projects, mechProjects, people } = await rfqOptions((await getCurrentUser())!);
  return <RfqApp initialKind="mech" projects={projects} mechProjects={mechProjects} people={people} />;
}
