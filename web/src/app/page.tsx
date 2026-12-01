import Link from "next/link";
import { db } from "@/lib/db";
import NewProjectForm from "@/components/NewProjectForm";

export const dynamic = "force-dynamic";

export default async function Home() {
  const projects = await db.project.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { tasks: true } } },
  });
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">專案</h1>
      <NewProjectForm />
      <ul className="space-y-2">
        {projects.map((p) => (
          <li key={p.id}>
            <Link href={`/projects/${p.id}`} className="block rounded-lg border bg-white p-4 hover:shadow">
              <div className="font-medium">{p.name}</div>
              <div className="text-sm text-slate-500">{p.description} · {p._count.tasks} 個任務</div>
            </Link>
          </li>
        ))}
        {projects.length === 0 && <li className="text-slate-500">還沒有專案，先建立一個。</li>}
      </ul>
    </div>
  );
}
