import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getRole } from "@/lib/permissions";
import { projectFeed } from "@/lib/projectActivity";
import LocalTime from "@/components/LocalTime";

export const dynamic = "force-dynamic";
export const metadata = { title: "專案動態 · M Projects" };

export default async function ActivityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!(await getRole(user.id, id))) notFound(); // 非成員看不到

  const raw = (await searchParams).before;
  const parsed = raw ? new Date(raw) : null;
  const before = parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined;
  const [project, feed] = await Promise.all([db.project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } }), projectFeed(id, before)]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
      </nav>
      <h1 className="text-2xl font-bold">📰 專案動態</h1>
      <p className="text-sm text-slate-500">這個專案所有任務的變更與留言，由新到舊。</p>
      <ul className="divide-y rounded-lg border bg-white" data-testid="feed">
        {feed.items.map((i) => (
          <li key={i.key} className="space-y-0.5 px-3 py-2 text-sm">
            <div>
              <span className="font-medium">{i.actor}</span> 在{" "}
              <Link href={`/projects/${project.id}/tasks/${i.taskId}`} className="font-medium text-blue-700 hover:underline">{i.taskTitle}</Link>
              {i.kind === "comment" ? " " : "："}
              <span className="text-slate-700">{i.text}</span>
              {i.viaAi && <span className="ml-1 rounded bg-violet-100 px-1 text-xs text-violet-700">透過 AI</span>}
            </div>
            <LocalTime iso={i.at} />
          </li>
        ))}
        {feed.items.length === 0 && <li className="px-3 py-6 text-center text-slate-400">還沒有任何動態</li>}
      </ul>
      {feed.next && (
        <Link href={`?before=${encodeURIComponent(feed.next)}`} className="block rounded border bg-white py-2 text-center text-sm hover:bg-slate-50">載入更早的動態</Link>
      )}
    </div>
  );
}
