import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { toDateOnly, isOverdue } from "@/lib/dates";
import { labelStyle } from "@/lib/labelColors";

export const dynamic = "force-dynamic";
// 分享頁不要被搜尋引擎收錄，也不要把網址（含代碼）當作 Referer 傳給外部網站
export const metadata: Metadata = { title: "專案看板（唯讀）", robots: { index: false, follow: false }, referrer: "no-referrer" };

const COLUMNS = [
  { key: "todo", label: "待辦" },
  { key: "in_progress", label: "進行中" },
  { key: "done", label: "完成" },
];
const PRIO: Record<string, string> = { high: "高", medium: "中", low: "低" };

/** 公開唯讀看板：只顯示標題、優先級、截止日、負責人名字與標籤。不含描述、留言、附件、成員 Email。 */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) notFound();
  const link = await db.shareLink.findUnique({
    where: { token },
    select: {
      project: {
        select: {
          name: true,
          tasks: {
            orderBy: [{ position: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              title: true,
              status: true,
              priority: true,
              dueDate: true,
              assignee: { select: { name: true } },
              labels: { select: { label: { select: { name: true, color: true } } } },
            },
          },
        },
      },
    },
  });
  if (!link) notFound();
  const { project } = link;
  const total = project.tasks.length;
  const done = project.tasks.filter((t) => t.status === "done").length;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{project.name}</h1>
        <p className="text-sm text-slate-500">
          唯讀分享 · 已完成 {done}/{total}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const tasks = project.tasks.filter((t) => t.status === col.key);
          return (
            <section key={col.key} aria-label={col.label} className="min-h-24 rounded-lg bg-slate-100 p-3">
              <h2 className="mb-2 font-semibold">
                {col.label} <span className="text-slate-400">{tasks.length}</span>
              </h2>
              <ul className="space-y-2">
                {tasks.map((t) => {
                  const due = t.dueDate ? toDateOnly(t.dueDate) : null;
                  return (
                    <li key={t.id} data-testid="share-card" className="rounded border bg-white p-3 shadow-sm">
                      <div className="font-medium">{t.title}</div>
                      {t.labels.length > 0 && (
                        <ul className="mt-1 flex flex-wrap gap-1" aria-label="標籤">
                          {t.labels.map((l) => <li key={l.label.name} className={`rounded px-1.5 text-xs ${labelStyle(l.label.color)}`}>{l.label.name}</li>)}
                        </ul>
                      )}
                      <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
                        <span>優先 {PRIO[t.priority] ?? t.priority}</span>
                        {t.assignee && <span>@{t.assignee.name}</span>}
                        {due && <span className={isOverdue(due, t.status) ? "text-red-600" : ""}>{due}{isOverdue(due, t.status) && " 逾期"}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
