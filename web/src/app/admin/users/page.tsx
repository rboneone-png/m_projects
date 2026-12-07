import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { adminIds, isAdmin } from "@/lib/admin";
import { isRegistrationOpen } from "@/lib/registration";
import AdminNav from "@/components/AdminNav";
import AdminUsers from "@/components/AdminUsers";

export const dynamic = "force-dynamic";
export const metadata = { title: "使用者與邀請 · M Projects" };

export default async function AdminUsersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/users");
  if (!(await isAdmin(user))) notFound(); // 非管理者看不到

  const [users, registrationOpen] = await Promise.all([
    db.user.findMany({
      select: { id: true, name: true, email: true, jobFunction: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    isRegistrationOpen(),
  ]);
  const admins = new Set(await adminIds());
  const rows = users.map((u) => ({ id: u.id, name: u.name, email: u.email, jobFunction: u.jobFunction, admin: admins.has(u.id), me: u.id === user.id }));

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <AdminNav current="users" />
      <AdminUsers users={rows} registrationOpen={registrationOpen} />
    </div>
  );
}
