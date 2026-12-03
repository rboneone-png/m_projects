"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isOverdue, overdueDays } from "@/lib/dates";
import { labelStyle, type LabelInfo } from "@/lib/labelColors";
import { filterToParams, isFilterActive, matchTask, parseFilter, parseSort, sortTasks, type TaskFilter } from "@/lib/taskFilter";

type Task = {
  id: string;
  title: string;
  status: string;
  priority: string;
  assignee: string | null;
  assigneeId: string | null;
  dueDate: string | null; // YYYY-MM-DD
  repeat: string;
  estimateHours: number | null;
  updatedAt: string;
  actualHours: number | null;
  blocked: boolean;
  labels: LabelInfo[];
  commentCount: number;
  attachmentCount: number;
  checklist: { done: number; total: number };
};

const COLUMNS = [
  { key: "todo", label: "待辦" },
  { key: "in_progress", label: "進行中" },
  { key: "done", label: "完成" },
];
const OLD_DONE_DAYS = 14;
const PRIORITY_LABEL: Record<string, string> = { high: "高", medium: "中", low: "低" };
const PRIORITY: Record<string, string> = {
  high: "bg-red-100 text-red-700",
  medium: "bg-amber-100 text-amber-700",
  low: "bg-slate-100 text-slate-600",
};

export default function Board({
  projectId,
  tasks: allTasks,
  labels,
  views,
  templates,
  canEdit,
  wipLimit,
  members,
  currentUserId,
}: {
  projectId: string;
  tasks: Task[];
  labels: LabelInfo[];
  views: { id: string; name: string; query: string }[];
  templates: { id: string; name: string; title: string; items: number }[];
  canEdit: boolean;
  wipLimit: number | null;
  members: { id: string; name: string }[];
  currentUserId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [title, setTitle] = useState("");
  // 批次選取模式
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkError, setBulkError] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  // 欄位收合（每個專案各自記在這台瀏覽器）
  const collapseKey = `collapsed:${projectId}`;
  const [collapsed, setCollapsed] = useState<string[]>([]);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(collapseKey) ?? "[]");
      if (Array.isArray(v)) setCollapsed(v.filter((x) => typeof x === "string"));
    } catch {}
  }, [collapseKey]);
  const toggleCollapsed = (key: string) =>
    setCollapsed((cur) => {
      const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
      try {
        localStorage.setItem(collapseKey, JSON.stringify(next));
      } catch {}
      return next;
    });

  // 篩選條件存在網址；關鍵字另外用本地狀態，打字時不會卡
  const filter = parseFilter(new URLSearchParams(searchParams.toString()));
  const [q, setQ] = useState(filter.q);
  const sort = parseSort(searchParams.get("sort"));
  const setFilter = (patch: Partial<TaskFilter>, nextSort: string = sort) => {
    const params = filterToParams({ ...filter, q, ...patch });
    if (nextSort !== "manual") params.set("sort", nextSort);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const active = isFilterActive({ ...filter, q });
  const tasks = allTasks.filter((t) => matchTask({ ...t, labelIds: t.labels.map((l) => l.id) }, { ...filter, q: q.trim() }, currentUserId));
  const unassignedCount = allTasks.filter((t) => !t.assigneeId && t.status !== "done").length;
  const select = "rounded border bg-white px-2 py-1.5 text-sm";

  // 「完成」欄預設只顯示最近 14 天完成的，舊的收起來（有篩選時不收，才找得到舊任務）
  const [showOldDone, setShowOldDone] = useState(false);
  const oldDoneCutoff = new Date(new Date().getTime() - OLD_DONE_DAYS * 86_400_000).toISOString();
  const isOldDone = (t: Task) => t.status === "done" && t.updatedAt < oldDoneCutoff;
  const collapseOld = !showOldDone && !active;
  const visibleIn = (status: string) => tasks.filter((t) => t.status === status && !(collapseOld && isOldDone(t)));
  const hiddenOldDone = collapseOld ? tasks.filter(isOldDone).length : 0;

  // 儲存的檢視：目前篩選剛好等於某個檢視時，下拉選單會停在那個檢視
  const currentQuery = filterToParams({ ...filter, q: q.trim() }).toString();
  const currentView = views.find((v) => v.query === currentQuery);
  const [saving, setSaving] = useState(false);
  const [viewName, setViewName] = useState("");
  const [viewError, setViewError] = useState("");
  const applyView = (id: string) => {
    const v = views.find((x) => x.id === id);
    if (!v) return;
    setQ(parseFilter(new URLSearchParams(v.query)).q);
    router.replace(`${pathname}?${v.query}`, { scroll: false });
  };
  const saveView = async () => {
    setViewError("");
    const r = await fetch(`/api/projects/${projectId}/views`, { method: "POST", body: JSON.stringify({ name: viewName, query: currentQuery }) });
    if (!r.ok) return setViewError((await r.json().catch(() => ({}))).error ?? "儲存失敗");
    setSaving(false);
    setViewName("");
    router.refresh();
  };
  const createFromTemplate = async (id: string) => {
    await fetch(`/api/projects/${projectId}/templates/${id}`, { method: "POST" });
    router.refresh();
  };
  const deleteTemplate = async (id: string, name: string) => {
    if (!confirm(`刪除範本「${name}」？已建立的任務不受影響。`)) return;
    await fetch(`/api/projects/${projectId}/templates/${id}`, { method: "DELETE" });
    router.refresh();
  };
  const deleteView = async (id: string) => {
    await fetch(`/api/projects/${projectId}/views/${id}`, { method: "DELETE" });
    router.refresh();
  };

  /** 移到某一欄，放在 beforeId 這張卡片前面（沒給＝最下面） */
  const move = async (id: string, status: string, beforeId: string | null = null) => {
    if (!id || id === beforeId) return;
    await fetch(`/api/tasks/${id}/move`, { method: "POST", body: JSON.stringify({ status, beforeId }) });
    router.refresh();
  };

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const exitSelect = () => {
    setSelecting(false);
    setSelected([]);
    setBulkError("");
  };
  const bulk = async (body: object) => {
    setBulkError("");
    setBulkBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tasks/bulk`, { method: "POST", body: JSON.stringify({ taskIds: selected, ...body }) });
      if (!res.ok) return setBulkError((await res.json().catch(() => ({}))).error ?? "批次操作失敗");
      setSelected([]);
      router.refresh();
    } catch {
      setBulkError("網路錯誤，請再試一次");
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          await fetch("/api/tasks", { method: "POST", body: JSON.stringify({ projectId, title, quick: true }) });
          setTitle("");
          router.refresh();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded border bg-white px-3 py-2"
          placeholder="新增任務（可寫：!高 @小明 #標籤 明天）"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="shrink-0 whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-white">新增</button>
      </form>
      )}
      {canEdit && templates.length > 0 && (
        <details className="text-sm" data-testid="templates">
          <summary className="cursor-pointer text-slate-500">📋 從範本新增（{templates.length}）</summary>
          <ul className="mt-2 space-y-1">
            {templates.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <button onClick={() => createFromTemplate(t.id)} className="rounded border bg-white px-2 py-0.5 hover:bg-slate-50" title={t.title}>
                  ＋ {t.name}
                </button>
                <span className="text-xs text-slate-400">{t.items > 0 ? `${t.items} 項檢查清單` : ""}</span>
                <button onClick={() => deleteTemplate(t.id, t.name)} aria-label={`刪除範本 ${t.name}`} className="text-xs text-slate-400 hover:text-red-600">刪除</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!canEdit && <p className="text-sm text-slate-500">你是檢視者，只能查看。</p>}

      <div className="flex flex-wrap items-center gap-2" role="search">
        <input
          type="search"
          aria-label="搜尋任務"
          placeholder="🔍 搜尋任務標題"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          onBlur={() => q.trim() !== filter.q && setFilter({ q: q.trim() })}
          onKeyDown={(e) => e.key === "Enter" && setFilter({ q: q.trim() })}
          className="min-w-40 flex-1 rounded border bg-white px-3 py-1.5 text-sm"
        />
        <button
          type="button"
          aria-pressed={filter.who === "me"}
          onClick={() => setFilter({ who: filter.who === "me" ? "" : "me" })}
          className={`rounded border px-2 py-1.5 text-sm ${filter.who === "me" ? "bg-slate-900 text-white" : "bg-white"}`}
        >
          👤 只看我的
        </button>
        {unassignedCount > 0 && filter.who !== "none" && (
          <button type="button" data-testid="unassigned-chip" onClick={() => setFilter({ who: "none" })} className="rounded border bg-amber-50 px-2 py-1.5 text-sm text-amber-900">
            未指派 {unassignedCount}
          </button>
        )}
        <select aria-label="負責人" value={filter.who} onChange={(e) => setFilter({ who: e.target.value })} className={select}>
          <option value="">所有負責人</option>
          <option value="me">我負責的</option>
          <option value="none">未指派</option>
          {members
            .filter((m) => m.id !== currentUserId)
            .map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
        </select>
        <select aria-label="優先級" value={filter.prio} onChange={(e) => setFilter({ prio: e.target.value })} className={select}>
          <option value="">所有優先級</option>
          {Object.entries(PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="截止日" value={filter.due} onChange={(e) => setFilter({ due: e.target.value })} className={select}>
          <option value="">所有截止日</option>
          <option value="overdue">已逾期</option>
          <option value="today">今天到期</option>
          <option value="week">7 天內到期</option>
          <option value="none">沒有截止日</option>
        </select>
        {labels.length > 0 && (
          <select aria-label="標籤" value={filter.label} onChange={(e) => setFilter({ label: e.target.value })} className={select}>
            <option value="">所有標籤</option>
            {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
        <select aria-label="排序" value={sort} onChange={(e) => setFilter({}, e.target.value)} className={select}>
          <option value="manual">手動排序</option>
          <option value="due">依截止日</option>
          <option value="priority">依優先級</option>
        </select>
        {views.length > 0 && (
          <select aria-label="我的檢視" value={currentView?.id ?? ""} onChange={(e) => applyView(e.target.value)} className={select}>
            <option value="" disabled>📌 我的檢視</option>
            {views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        )}
        {currentView && (
          <button onClick={() => deleteView(currentView.id)} className="text-sm text-slate-500 hover:text-red-600" data-testid="view-delete">
            刪除檢視「{currentView.name}」
          </button>
        )}
        {active && !currentView && !saving && (
          <button onClick={() => setSaving(true)} className="text-sm text-slate-500 hover:text-slate-900" data-testid="view-save-open">
            📌 儲存這組篩選
          </button>
        )}
        {active && saving && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveView();
            }}
            className="flex items-center gap-1"
          >
            <input aria-label="檢視名稱" autoFocus maxLength={30} value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="檢視名稱" className="w-32 rounded border bg-white px-2 py-1 text-sm" />
            <button className="rounded bg-slate-900 px-2 py-1 text-sm text-white">儲存</button>
            <button type="button" onClick={() => setSaving(false)} className="text-sm text-slate-500">取消</button>
            {viewError && <span role="alert" className="text-sm text-red-600">{viewError}</span>}
          </form>
        )}
        {active && (
          <>
            <span className="text-sm text-slate-500" data-testid="filter-count">
              符合 {tasks.length} / {allTasks.length} 個任務
            </span>
            <button
              onClick={() => {
                setQ("");
                router.replace(pathname, { scroll: false });
              }}
              className="text-sm text-slate-500 hover:text-slate-900"
            >
              清除篩選
            </button>
          </>
        )}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button onClick={() => (selecting ? exitSelect() : setSelecting(true))} aria-pressed={selecting} className="rounded border bg-white px-2 py-1 hover:bg-slate-50">
            {selecting ? "✕ 結束選取" : "☑ 選取多個"}
          </button>
          {selecting && (
            <>
              <span data-testid="selected-count">已選 {selected.length} 個</span>
              <button onClick={() => setSelected(tasks.map((t) => t.id))} className="text-slate-500 hover:text-slate-900">全選目前顯示的</button>
              {selected.length > 0 && (
                <>
                  <select aria-label="批次改狀態" disabled={bulkBusy} value="" onChange={(e) => e.target.value && bulk({ patch: { status: e.target.value } })} className={select}>
                    <option value="">改狀態…</option>
                    {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                  <select aria-label="批次改優先級" disabled={bulkBusy} value="" onChange={(e) => e.target.value && bulk({ patch: { priority: e.target.value } })} className={select}>
                    <option value="">改優先級…</option>
                    {Object.entries(PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <select aria-label="批次改負責人" disabled={bulkBusy} value="" onChange={(e) => e.target.value && bulk({ patch: { assigneeId: e.target.value === "none" ? null : e.target.value } })} className={select}>
                    <option value="">改負責人…</option>
                    <option value="none">（未指派）</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <button
                    disabled={bulkBusy}
                    onClick={() => confirm(`刪除選取的 ${selected.length} 個任務？留言與附件也會一併刪除，無法復原。`) && bulk({ delete: true })}
                    className="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                  >
                    刪除
                  </button>
                </>
              )}
            </>
          )}
          {bulkError && <span role="alert" className="text-red-600">⚠️ {bulkError}</span>}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <div
            key={col.key}
            className="min-h-40 rounded-lg bg-slate-100 p-3"
            onDragOver={(e) => canEdit && e.preventDefault()}
            onDrop={(e) => canEdit && move(e.dataTransfer.getData("id"), col.key)}
          >
            <h2 className="mb-2 font-semibold">
              <button
                type="button"
                data-testid={`col-toggle-${col.key}`}
                aria-expanded={!collapsed.includes(col.key)}
                aria-label={`${collapsed.includes(col.key) ? "展開" : "收合"}${col.label}欄`}
                onClick={() => toggleCollapsed(col.key)}
                className="mr-1 text-xs text-slate-400 hover:text-slate-700"
              >
                {collapsed.includes(col.key) ? "▶" : "▼"}
              </button>
              {col.label}{" "}
              {(() => {
                const n = tasks.filter((t) => t.status === col.key).length;
                if (col.key !== "in_progress" || wipLimit === null) return <span className="text-slate-400">{n}</span>;
                const over = n > wipLimit;
                return (
                  <span data-testid="wip" data-over={over} className={over ? "font-bold text-red-600" : "text-slate-400"} title={over ? `超過進行中上限 ${wipLimit}` : `進行中上限 ${wipLimit}`}>
                    {n}/{wipLimit}{over && " ⚠️"}
                  </span>
                );
              })()}
            </h2>
            <div className="space-y-2" hidden={collapsed.includes(col.key)}>
              {sortTasks(visibleIn(col.key), sort)
                .map((t, i, colTasks) => {
                  const overdue = isOverdue(t.dueDate, t.status);
                  return (
                    <div
                      key={t.id}
                      draggable={canEdit && !selecting && sort === "manual"}
                      data-testid="card"
                      onDragStart={(e) => e.dataTransfer.setData("id", t.id)}
                      onDragOver={(e) => canEdit && e.preventDefault()}
                      onDrop={(e) => {
                        if (!canEdit) return;
                        e.stopPropagation(); // 放在卡片上＝插到這張前面；放在欄位空白處才是放最下面
                        move(e.dataTransfer.getData("id"), col.key, t.id);
                      }}
                      className={`rounded border bg-white p-3 shadow-sm ${canEdit && !selecting ? "cursor-grab" : ""} ${selected.includes(t.id) ? "ring-2 ring-blue-400" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        {selecting && <input type="checkbox" aria-label={`選取「${t.title}」`} checked={selected.includes(t.id)} onChange={() => toggle(t.id)} className="mt-1 shrink-0" />}
                        <Link
                          href={`/projects/${projectId}/tasks/${t.id}`}
                          draggable={false}
                          className="font-medium hover:underline"
                        >
                          {t.title}
                        </Link>
                        {canEdit && !selecting && sort === "manual" && (
                          <span className="flex shrink-0 text-xs text-slate-400">
                            <button aria-label={`上移「${t.title}」`} disabled={i === 0} onClick={() => move(t.id, col.key, colTasks[i - 1].id)} className="px-1 hover:text-slate-900 disabled:opacity-30">▲</button>
                            <button aria-label={`下移「${t.title}」`} disabled={i === colTasks.length - 1} onClick={() => move(t.id, col.key, colTasks[i + 2]?.id ?? null)} className="px-1 hover:text-slate-900 disabled:opacity-30">▼</button>
                          </span>
                        )}
                      </div>
                      {t.labels.length > 0 && (
                        <ul className="mt-1 flex flex-wrap gap-1" aria-label="標籤">
                          {t.labels.map((l) => <li key={l.id} className={`rounded px-1.5 text-xs ${labelStyle(l.color)}`}>{l.name}</li>)}
                        </ul>
                      )}
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        <span className={`rounded px-1.5 ${PRIORITY[t.priority]}`}>優先 {PRIORITY_LABEL[t.priority] ?? t.priority}</span>
                        {t.assignee && <span className="text-slate-500">@{t.assignee}</span>}
                        {t.commentCount > 0 && <span className="text-slate-500" title="留言數">💬 {t.commentCount}</span>}
                        {t.attachmentCount > 0 && <span className="text-slate-500" title="附件數">📎 {t.attachmentCount}</span>}
                        {t.checklist.total > 0 && (
                          <span
                            className={t.checklist.done === t.checklist.total ? "text-green-600" : "text-slate-500"}
                            title="檢查清單"
                            data-testid="card-checklist"
                          >
                            ☑ {t.checklist.done}/{t.checklist.total}
                          </span>
                        )}
                        {t.blocked && <span className="rounded bg-amber-100 px-1.5 text-amber-800" title="還有前置任務沒完成" data-testid="card-blocked">🔒 被擋住</span>}
                        {t.estimateHours !== null && <span className="text-slate-500" title="預估工時" data-testid="card-estimate">⏱ {t.estimateHours}h</span>}
                        {t.actualHours !== null && (
                          <span className={t.estimateHours !== null && t.actualHours > t.estimateHours ? "text-red-600" : "text-slate-500"} title="實際工時" data-testid="card-actual">
                            ✔ {t.actualHours}h
                          </span>
                        )}
                        {t.repeat !== "none" && <span className="text-slate-500" title="重複任務" data-testid="card-repeat">🔁</span>}
                        {t.dueDate && (
                          <span className={overdue ? "text-red-600" : "text-slate-500"}>
                            {t.dueDate}
                            {overdue && <span data-testid="overdue-days"> 逾期 {overdueDays(t.dueDate, t.status)} 天</span>}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
            {col.key === "done" && hiddenOldDone > 0 && (
              <button onClick={() => setShowOldDone(true)} className="mt-2 text-sm text-slate-500 hover:text-slate-900" data-testid="show-old-done">
                另有 {hiddenOldDone} 個超過 {OLD_DONE_DAYS} 天前完成的已收起，點此顯示
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
