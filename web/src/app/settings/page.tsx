import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AccountSettings from "@/components/AccountSettings";

export const dynamic = "force-dynamic";
export const metadata = { title: "帳號設定" };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  return <AccountSettings user={user} />;
}
