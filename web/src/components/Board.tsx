"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Task = {
  id: string;
  title: string;
  status: string;
  priority: string;
  assignee: string | null;
  dueDate: string | null;
};

const COLUMNS = [
  { key: "todo", label: "待辦" },
  { key: "in_progress", label: "進行中" },
  { key: "done", label: "完成" },
];
const PRIORITY: Record<string, string> = {
  high: "bg-red-100 text-red-700",
  medium: "bg-amber-100 text-amber-700",
  low: "bg-slate-100 text-slate-600",
};

export default function Board({ projectId, tasks, canEdit }: { projectId: string; tasks: Task[]; canEdit: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");

  const move = async (id: string, status: string) => {
    await fetch(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          await fetch("/api/tasks", { method: "POST", body: JSON.stringify({ projectId, title }) });
          setTitle("");
          router.refresh();
        }}
      >
        <input
          className="flex-1 rounded border bg-white px-3 py-2"
          placeholder="新增任務"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="rounded bg-slate-900 px-4 py-2 text-white">新增</button>
      </form>
      )}
      {!canEdit && <p className="text-sm text-slate-500">你是檢視者，只能查看。</p>}

      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <div
            key={col.key}
            className="min-h-40 rounded-lg bg-slate-100 p-3"
            onDragOver={(e) => canEdit && e.preventDefault()}
            onDrop={(e) => canEdit && move(e.dataTransfer.getData("id"), col.key)}
          >
            <h2 className="mb-2 font-semibold">
              {col.label} <span className="text-slate-400">{tasks.filter((t) => t.status === col.key).length}</span>
            </h2>
            <div className="space-y-2">
              {tasks
                .filter((t) => t.status === col.key)
                .map((t) => {
                  const overdue = t.dueDate && t.status !== "done" && new Date(t.dueDate) < new Date();
                  return (
                    <div
                      key={t.id}
                      draggable={canEdit}
                      onDragStart={(e) => e.dataTransfer.setData("id", t.id)}
                      className={`rounded border bg-white p-3 shadow-sm ${canEdit ? "cursor-grab" : ""}`}
                    >
                      <div className="font-medium">{t.title}</div>
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        <span className={`rounded px-1.5 ${PRIORITY[t.priority]}`}>{t.priority}</span>
                        {t.assignee && <span className="text-slate-500">@{t.assignee}</span>}
                        {t.dueDate && (
                          <span className={overdue ? "text-red-600" : "text-slate-500"}>
                            {t.dueDate.slice(0, 10)}
                            {overdue && " 逾期"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
