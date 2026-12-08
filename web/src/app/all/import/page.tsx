import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import ImportTasks from "@/components/ImportTasks";

export const dynamic = "force-dynamic";
export const metadata = { title: "匯入任務 · M Projects" };

/** 匯入 CSV：先選要匯入哪個專案（只列自己能編輯的），再進入原本的匯入流程 */
export default async function AllImportPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const rows = await db.projectMember.findMany({ where: { userId: user.id, role: { in: ["owner", "editor"] } }, include: { project: { select: { id: true, name: true } } } });
  const projects = rows.map((r) => r.project).sort((a, b) => a.name.localeCompare(b.name));
  const { project: pid } = await searchParams;
  const picked = projects.find((p) => p.id === pid);
  if (picked) {
    const members = await db.projectMember.findMany({ where: { projectId: picked.id }, include: { user: { select: { id: true, name: true } } } });
    return (
      <div className="space-y-3">
        <Link href="/all/import" className="text-sm text-slate-500 hover:underline">← 重新選擇專案</Link>
        <ImportTasks projectId={picked.id} projectName={picked.name} members={members.map((m) => m.user)} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <h1 className="text-2xl font-bold">⬆️ 匯入任務（CSV）</h1>
      <p className="text-sm text-slate-500">選擇要匯入到哪個專案（只列出你能編輯的專案）。</p>
      <ul className="divide-y rounded-lg border bg-white" data-testid="import-projects">
        {projects.map((p) => (
          <li key={p.id}><Link href={`/all/import?project=${p.id}`} className="block px-3 py-2 hover:bg-slate-50">{p.name}</Link></li>
        ))}
        {projects.length === 0 && <li className="px-3 py-6 text-center text-slate-400">沒有可以匯入的專案</li>}
      </ul>
    </div>
  );
}
