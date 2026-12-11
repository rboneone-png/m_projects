import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import MechData from "@/components/mech/MechData";

export const metadata = { title: "匯入匯出 · 機構專案" };
export default async function MechDataPage() {
  return <MechData admin={await isAdmin((await getCurrentUser())!)} />;
}
