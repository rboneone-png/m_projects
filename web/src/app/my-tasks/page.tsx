import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { addDays, toDateOnly, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";

export const dynamic = "force-dynamic";
export const metadata = { title: "我的任務 · M Projects" };

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中" };
const PRIORITY: Record<string, string> = { high: "高", medium: "中", low: "低" };
const PRIO_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** 跨專案列出「我負責、未完成」的任務，依截止日分組 */
export default async function MyTasks({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { project: projectFilter } = await searchParams;
  const tasks = await db.task.findMany({
    // 只列目前仍是成員的專案
    where: { assigneeId: user.id, status: { not: "done" }, project: { archivedAt: null, members: { some: { userId: user.id } } } },
    include: { project: { select: { id: true, name: true } } },
    take: 500,
  });

  // 我關注（但不是我負責）的未完成任務
  const watched = await db.task.findMany({
    where: {
      watchers: { some: { userId: user.id } },
      OR: [{ assigneeId: null }, { assigneeId: { not: user.id } }],
      status: { not: "done" },
      project: { archivedAt: null, members: { some: { userId: user.id } } },
    },
    include: { project: { select: { id: true, name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  const projects = [...new Map(tasks.map((t) => [t.project.id, t.project.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const today = todayIn(reminderTimeZone());
  const weekEnd = addDays(today, 6);
  const rows = tasks
    .filter((t) => !projectFilter || t.project.id === projectFilter)
    .map((t) => ({ ...t, due: t.dueDate ? toDateOnly(t.dueDate) : null }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]);
  type Row = (typeof rows)[number];
  const groups = [
    { key: "overdue", label: "已逾期", items: [] as Row[] },
    { key: "today", label: "今天到期", items: [] as Row[] },
    { key: "week", label: "7 天內到期", items: [] as Row[] },
    { key: "later", label: "之後", items: [] as Row[] },
    { key: "none", label: "沒有截止日", items: [] as Row[] },
  ];
  for (const t of rows) {
    const g = !t.due ? "none" : t.due < today ? "overdue" : t.due === today ? "today" : t.due <= weekEnd ? "week" : "later";
    groups.find((x) => x.key === g)!.items.push(t);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">
        我的任務 <span className="text-base font-normal text-slate-500">{rows.length} 個未完成</span>
      </h1>
      {projects.length > 1 && (
        <form className="flex items-center gap-2 text-sm" method="get">
          <select aria-label="專案篩選" name="project" defaultValue={projectFilter ?? ""} className="rounded border bg-white px-2 py-1">
            <option value="">所有專案</option>
            {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button className="rounded border bg-white px-2 py-1">篩選</button>
        </form>
      )}
      {rows.length > 0 && (
        <a href="/api/account/my-tasks" download className="inline-block text-sm text-slate-600 hover:underline">⬇️ 匯出 CSV</a>
      )}
      {rows.length === 0 && <p className="rounded-lg border bg-white p-6 text-center text-slate-500">目前沒有指派給你的未完成任務 🎉</p>}
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <section key={g.key} data-testid={`group-${g.key}`} className="space-y-2">
            <h2 className={`font-semibold ${g.key === "overdue" ? "text-red-600" : ""}`}>
              {g.label} <span className="text-slate-400">{g.items.length}</span>
            </h2>
            <ul className="divide-y rounded-lg border bg-white">
              {g.items.map((t) => (
                <li key={t.id}>
                  <Link href={`/projects/${t.project.id}/tasks/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50">
                    <span className="w-full min-w-0 break-words font-medium sm:w-auto sm:flex-1">{t.title}</span>
                    <span className="text-xs text-slate-500">{t.project.name}</span>
                    <span className="text-xs text-slate-500">{STATUS[t.status] ?? t.status}</span>
                    <span className="text-xs text-slate-500">優先 {PRIORITY[t.priority] ?? t.priority}</span>
                    {t.due && <span className={`text-xs ${g.key === "overdue" ? "text-red-600" : "text-slate-500"}`}>{t.due}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {watched.length > 0 && (
        <section data-testid="watching" className="space-y-2">
          <h2 className="font-semibold">
            我關注的 <span className="text-slate-400">{watched.length}</span>
          </h2>
          <ul className="divide-y rounded-lg border bg-white">
            {watched.map((t) => (
              <li key={t.id}>
                <Link href={`/projects/${t.project.id}/tasks/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50">
                  <span className="w-full min-w-0 break-words font-medium sm:w-auto sm:flex-1">{t.title}</span>
                  <span className="text-xs text-slate-500">{t.project.name}</span>
                  <span className="text-xs text-slate-500">{STATUS[t.status] ?? t.status}</span>
                  {t.dueDate && <span className="text-xs text-slate-500">{toDateOnly(t.dueDate)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
