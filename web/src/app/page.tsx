import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isRole, ROLE_LABEL } from "@/lib/permissions";
import NewProjectForm from "@/components/NewProjectForm";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const memberships = await db.projectMember.findMany({
    where: { userId: user.id },
    include: { project: { include: { _count: { select: { tasks: true } } } } },
    orderBy: { project: { createdAt: "desc" } },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">我的專案</h1>
      <NewProjectForm />
      <ul className="space-y-2">
        {memberships.map(({ project: p, role }) => (
          <li key={p.id}>
            <Link href={`/projects/${p.id}`} className="block rounded-lg border bg-white p-4 hover:shadow">
              <div className="flex items-center justify-between">
                <span className="font-medium">{p.name}</span>
                <span className="rounded bg-slate-100 px-2 text-xs text-slate-600">
                  {isRole(role) ? ROLE_LABEL[role] : role}
                </span>
              </div>
              <div className="text-sm text-slate-500">{p.description} · {p._count.tasks} 個任務</div>
            </Link>
          </li>
        ))}
        {memberships.length === 0 && <li className="text-slate-500">還沒有專案，先建立一個。</li>}
      </ul>
    </div>
  );
}
