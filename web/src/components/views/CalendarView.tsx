import Link from "next/link";
import { db } from "@/lib/db";
import { toDateOnly, todayIn } from "@/lib/dates";
import type { Scope } from "@/components/views/ActivityView";
import { reminderTimeZone } from "@/lib/reminders";
import { monthGrid, parseMonth, shiftMonth } from "@/lib/calendar";

const PRIO_BAR: Record<string, string> = { high: "border-red-400", medium: "border-amber-400", low: "border-slate-300" };

/** 行事曆：單一專案或「所有專案」共用。base 是這個行事曆自己的路徑（切月份、篩選用相對連結，不需要）。 */
export default async function CalendarView({ scope, userId, sp, filter }: { scope: Scope; userId: string; sp: { m?: string; mine?: string; hideDone?: string; project?: string }; filter?: React.ReactNode }) {
  const project = scope.project;
  const today = todayIn(reminderTimeZone());
  const mine = sp.mine === "1", hideDone = sp.hideDone === "1";
  const ym = parseMonth(sp.m) ?? today.slice(0, 7);
  const proj = sp.project ? `&project=${sp.project}` : "";
  const keep = `${mine ? "&mine=1" : ""}${hideDone ? "&hideDone=1" : ""}${proj}`;
  const weeks = monthGrid(ym);
  const from = weeks[0][0].date;
  const to = weeks[weeks.length - 1][6].date;

  const tasks = await db.task.findMany({
    where: {
      projectId: { in: scope.ids },
      AND: [
        { OR: [{ dueDate: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, { dueDate: null, status: { not: "done" } }] },
        ...(mine ? [{ assigneeId: userId }] : []),
        ...(hideDone ? [{ status: { not: "done" } }] : []),
      ],
    },
    orderBy: [{ dueDate: "asc" }, { position: "asc" }],
    select: { id: true, projectId: true, title: true, status: true, priority: true, dueDate: true, assignee: { select: { name: true } }, project: { select: { name: true } } },
  });
  const byDay = new Map<string, typeof tasks>();
  const unscheduled = tasks.filter((t) => !t.dueDate);
  for (const t of tasks) {
    if (!t.dueDate) continue;
    const k = toDateOnly(t.dueDate);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const [y, m] = ym.split("-");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {project && (
        <nav className="text-sm text-slate-500">
          <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">🗓️ {project ? "行事曆" : "行事曆（所有專案）"}</h1>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {filter}
          <Link href={`?m=${shiftMonth(ym, -1)}${keep}`} aria-label="上個月" className="rounded border bg-white px-2 py-1 hover:bg-slate-50">←</Link>
          <span className="px-2 font-medium" data-testid="month">{y} 年 {Number(m)} 月</span>
          <Link href={`?m=${shiftMonth(ym, 1)}${keep}`} aria-label="下個月" className="rounded border bg-white px-2 py-1 hover:bg-slate-50">→</Link>
          <Link href={keep ? `?${keep.slice(1)}` : "?"} className="ml-1 rounded border bg-white px-2 py-1 hover:bg-slate-50">今天</Link>
          <Link href={`?m=${ym}${mine ? "" : "&mine=1"}${hideDone ? "&hideDone=1" : ""}${proj}`} aria-pressed={mine} className={`ml-2 rounded border px-2 py-1 ${mine ? "bg-slate-900 text-white" : "bg-white hover:bg-slate-50"}`}>只看我的</Link>
          <Link href={`?m=${ym}${mine ? "&mine=1" : ""}${hideDone ? "" : "&hideDone=1"}${proj}`} aria-pressed={hideDone} className={`rounded border px-2 py-1 ${hideDone ? "bg-slate-900 text-white" : "bg-white hover:bg-slate-50"}`}>隱藏已完成</Link>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[44rem]">
          <div className="grid grid-cols-7 text-center text-xs text-slate-500">
            {["日", "一", "二", "三", "四", "五", "六"].map((d) => <div key={d} className="py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-px rounded-lg border bg-slate-200">
            {weeks.flat().map(({ date, inMonth }) => {
              const tasks = byDay.get(date) ?? [];
              return (
                <div key={date} data-testid="day" data-date={date} className={`min-h-24 p-1 ${inMonth ? "bg-white" : "bg-slate-50 text-slate-400"}`}>
                  <div className={`mb-1 text-xs ${date === today ? "inline-block rounded-full bg-slate-900 px-1.5 text-white" : ""}`}>{Number(date.slice(8))}</div>
                  <ul className="space-y-1">
                    {tasks.map((t) => (
                      <li key={t.id}>
                        <Link
                          href={`/projects/${t.projectId}/tasks/${t.id}`}
                          title={`${project ? "" : `[${t.project.name}] `}${t.title}${t.assignee ? `（${t.assignee.name}）` : ""}`}
                          className={`block truncate rounded border-l-4 bg-slate-100 px-1 py-0.5 text-xs hover:bg-slate-200 ${PRIO_BAR[t.priority] ?? ""} ${t.status === "done" ? "text-slate-400 line-through" : date < today ? "text-red-700" : ""}`}
                        >
                          {project ? "" : `[${t.project.name}] `}{t.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <section className="rounded-lg border bg-white p-3" aria-label="未排期">
        <h2 className="mb-2 font-semibold">未排期（沒有截止日、還沒完成）<span className="text-slate-400"> {unscheduled.length}</span></h2>
        {unscheduled.length === 0 ? (
          <p className="text-sm text-slate-500">所有未完成的任務都有截止日。</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {unscheduled.map((t) => (
              <li key={t.id}>
                <Link href={`/projects/${t.projectId}/tasks/${t.id}`} className="block rounded border bg-slate-50 px-2 py-1 text-sm hover:bg-slate-100">{project ? "" : `[${t.project.name}] `}{t.title}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
