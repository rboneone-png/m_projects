"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { isOverdue, todayLocal } from "@/lib/dates";
import { parseDateWord } from "@/lib/quickAdd";
import Markdown from "./Markdown";
import LocalTime from "./LocalTime";
import TaskDependencies from "./TaskDependencies";
import TaskLabels from "./TaskLabels";
import type { LabelInfo } from "@/lib/labelColors";
import Checklist, { type ChecklistItem } from "./Checklist";
import Attachments, { type AttachmentItem } from "./Attachments";
import MentionTextarea, { emptyDraft, type Draft } from "./MentionTextarea";
import { EMOJIS, summarizeReactions, type ReactionRow } from "@/lib/reactions";
import { REPEATS, REPEAT_LABEL } from "@/lib/recurrence";
import { describeActivity as describe } from "@/lib/activityText";
import { decodeMentions, encodeMentions } from "@/lib/mentions";

type Task = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  dueDate: string | null; // YYYY-MM-DD
  repeat: string;
  estimateHours: number | null;
  actualHours: number | null;
  createdAt: string;
};
type Comment = { id: string; body: string; author: { id: string; name: string } | null; createdAt: string; edited: boolean; pinned: boolean; reactions: ReactionRow[] };
type Activity = { id: string; actor: string; field: string; from: string | null; to: string | null; viaAi: boolean; createdAt: string };

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIORITY: Record<string, string> = { low: "低", medium: "中", high: "高" };
const LIMITS = { title: 200, description: 10_000, comment: 5_000 };

export default function TaskDetail(props: {
  project: { id: string; name: string };
  task: Task;
  members: { id: string; name: string }[];
  labels: LabelInfo[];
  labelIds: string[];
  blockers: { id: string; title: string; status: string }[];
  blocking: { id: string; title: string; status: string }[];
  projectTasks: { id: string; title: string; status: string }[];
  watching: boolean;
  checklist: ChecklistItem[];
  attachments: AttachmentItem[];
  comments: Comment[];
  activities: Activity[];
  canEdit: boolean;
  isOwner: boolean;
  currentUserId: string;
}) {
  const { project, task, members, labels, labelIds, blockers, blocking, projectTasks, watching, checklist, attachments, comments, activities, canEdit, isOwner, currentUserId } = props;
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // 同一欄（同狀態）裡，依建立順序的上一個／下一個任務
  const sameColumn = projectTasks.filter((x) => x.status === task.status);
  const at = sameColumn.findIndex((x) => x.id === task.id);
  const prevTask = at > 0 ? sameColumn[at - 1] : null;
  const nextTask = at >= 0 && at < sameColumn.length - 1 ? sameColumn[at + 1] : null;
  const [title, setTitle] = useState(task.title);
  const [editingDesc, setEditingDesc] = useState(false);
  const [desc, setDesc] = useState(task.description);
  const [newComment, setNewComment] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<({ id: string } & Draft) | null>(null);
  // 可以 @提及的對象：自己以外的專案成員
  const mentionable = members.filter((m) => m.id !== currentUserId);
  const [busy, setBusy] = useState(false);

  /** 呼叫 API；成功後重新載入頁面資料（含活動紀錄） */
  async function call(url: string, method: string, body?: object) {
    setError("");
    setBusy(true);
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "發生錯誤");
      return false;
    }
    router.refresh();
    return true;
  }
  const patch = (body: object) => call(`/api/tasks/${task.id}`, "PATCH", body);

  const saveTitle = async () => {
    const t = title.trim();
    if (!t) return setTitle(task.title);
    if (t !== task.title && !(await patch({ title: t }))) setTitle(task.title);
  };

  const addComment = async () => {
    if (!newComment.text.trim() || busy) return;
    const body = encodeMentions(newComment.text, newComment.picked);
    if (await call(`/api/tasks/${task.id}/comments`, "POST", { body })) setNewComment(emptyDraft);
  };
  const ctrlEnter = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      fn();
    }
  };

  const overdue = isOverdue(task.dueDate, task.status);
  const field = "w-full rounded border bg-white px-2 py-1.5 text-sm disabled:bg-slate-50 disabled:text-slate-500";

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(window.location.href); setNotice("已複製任務連結"); } catch { setError("無法複製，請手動複製網址"); } }} className="ml-3 hover:underline">🔗 複製連結</button>
        {(prevTask || nextTask) && (
          <span className="float-right flex gap-3" data-testid="task-nav">
            {prevTask ? <Link href={`/projects/${project.id}/tasks/${prevTask.id}`} title={prevTask.title} className="hover:underline">◀ 上一個</Link> : <span className="text-slate-300">◀ 上一個</span>}
            {nextTask ? <Link href={`/projects/${project.id}/tasks/${nextTask.id}`} title={nextTask.title} className="hover:underline">下一個 ▶</Link> : <span className="text-slate-300">下一個 ▶</span>}
          </span>
        )}
      </nav>

      {error && <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}
      {notice && <div role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-800">✓ {notice}</div>}

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* 桌機：左欄（標題、描述、清單、附件、留言）＋右欄（欄位、活動紀錄）。
            手機：兩欄用 display: contents 拆開，依 order 排成 標題 → 欄位 → 描述 → … → 活動紀錄 */}
        <div className="contents min-w-0 flex-1 lg:block lg:space-y-6">
          {canEdit ? (
            // 用 textarea：長標題在手機上會換行而不是被截掉；高度隨內容（field-sizing），Enter 直接儲存
            <textarea
              aria-label="任務標題"
              value={title}
              rows={1}
              maxLength={LIMITS.title}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              className="order-1 field-sizing-content w-full resize-none rounded border border-transparent bg-transparent px-1 text-2xl font-bold break-words hover:border-slate-300 focus:border-slate-400 focus:bg-white"
            />
          ) : (
            <h1 className="order-1 px-1 text-2xl font-bold break-words">{task.title}</h1>
          )}

          <p className="order-1 px-1 text-xs text-slate-500" data-testid="task-created">建立於 <LocalTime iso={task.createdAt} /></p>

          <section className="order-3 space-y-2 rounded-lg border bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">描述</h2>
              {canEdit && !editingDesc && (
                <button onClick={() => setEditingDesc(true)} className="text-sm text-slate-500 hover:text-slate-900">編輯</button>
              )}
            </div>
            {editingDesc ? (
              <div className="space-y-2">
                <textarea
                  aria-label="任務描述"
                  value={desc}
                  maxLength={LIMITS.description}
                  onChange={(e) => setDesc(e.target.value)}
                  onKeyDown={ctrlEnter(async () => (await patch({ description: desc })) && setEditingDesc(false))}
                  rows={8}
                  placeholder="支援 Markdown"
                  className="w-full rounded border px-3 py-2 font-mono text-sm"
                />
                <div className="flex gap-2">
                  <button
                    disabled={busy}
                    onClick={async () => (await patch({ description: desc })) && setEditingDesc(false)}
                    className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                  >
                    儲存
                  </button>
                  <button
                    onClick={() => {
                      setDesc(task.description);
                      setEditingDesc(false);
                    }}
                    className="rounded border px-3 py-1.5 text-sm"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : task.description ? (
              <Markdown>{task.description}</Markdown>
            ) : (
              <p className="text-sm text-slate-400">沒有描述</p>
            )}
          </section>

          <div className="order-3"><TaskLabels projectId={project.id} taskId={task.id} all={labels} selected={labelIds} canEdit={canEdit} /></div>

          <div className="order-3"><TaskDependencies projectId={project.id} taskId={task.id} blockers={blockers} blocking={blocking} candidates={projectTasks} canEdit={canEdit} /></div>

          <div className="order-4"><Checklist taskId={task.id} items={checklist} canEdit={canEdit} /></div>

          <div className="order-5"><Attachments taskId={task.id} items={attachments} currentUserId={currentUserId} isOwner={isOwner} /></div>

          <section className="order-6 space-y-3 rounded-lg border bg-white p-4">
            <h2 className="font-semibold">留言 <span className="text-slate-400">{comments.length}</span></h2>
            {comments.length === 0 && <p className="text-sm text-slate-400">還沒有留言</p>}
            <ul className="space-y-4">
              {[...comments].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((c) => {
                const mine = c.author?.id === currentUserId;
                return (
                  <li key={c.id} className="space-y-1" data-testid="comment">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{c.author?.name ?? "已刪除的使用者"}</span>
                      <LocalTime iso={c.createdAt} />
                      {c.edited && <span className="text-xs text-slate-400">（已編輯）</span>}
                      {c.pinned && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800" data-testid="pinned">📌 已釘選</span>}
                      <span className="ml-auto flex gap-2 text-xs">
                        {canEdit && (
                          <button onClick={() => call(`/api/comments/${c.id}/pin`, c.pinned ? "DELETE" : "PUT")} className="text-slate-500 hover:text-slate-900">
                            {c.pinned ? "取消釘選" : "釘選"}
                          </button>
                        )}
                        {mine && editing?.id !== c.id && (
                          <button onClick={() => setEditing({ id: c.id, ...decodeMentions(c.body) })} className="text-slate-500 hover:text-slate-900">編輯</button>
                        )}
                        {(mine || isOwner) && (
                          <button
                            onClick={() => confirm("刪除這則留言？") && call(`/api/comments/${c.id}`, "DELETE")}
                            className="text-slate-500 hover:text-red-600"
                          >
                            刪除
                          </button>
                        )}
                      </span>
                    </div>
                    {editing?.id === c.id ? (
                      <div className="space-y-2">
                        <MentionTextarea
                          aria-label="編輯留言"
                          value={editing}
                          members={mentionable}
                          maxLength={LIMITS.comment}
                          onChange={(d) => setEditing({ id: c.id, ...d })}
                          rows={3}
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={async () =>
                              (await call(`/api/comments/${c.id}`, "PATCH", { body: encodeMentions(editing.text, editing.picked) })) &&
                              setEditing(null)
                            }
                            className="rounded bg-slate-900 px-3 py-1 text-sm text-white"
                          >
                            儲存
                          </button>
                          <button onClick={() => setEditing(null)} className="rounded border px-3 py-1 text-sm">取消</button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded bg-slate-50 px-3 py-2">
                        <Markdown members={members}>{c.body}</Markdown>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1" aria-label="表情回應">
                      {summarizeReactions(c.reactions, currentUserId).map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          disabled={busy}
                          aria-pressed={r.mine}
                          title={r.names.join("、")}
                          onClick={() => call(`/api/comments/${c.id}/reactions`, r.mine ? "DELETE" : "PUT", { emoji: r.emoji })}
                          className={`rounded-full border px-2 py-0.5 text-xs ${r.mine ? "border-blue-300 bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}
                        >
                          {r.emoji} {r.count}
                        </button>
                      ))}
                      <details className="relative">
                        <summary aria-label="新增表情回應" className="cursor-pointer list-none rounded-full border px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-50">☺ +</summary>
                        <div className="absolute left-0 z-10 mt-1 flex gap-1 rounded border bg-white p-1 shadow">
                          {EMOJIS.map((e) => (
                            <button
                              key={e}
                              type="button"
                              disabled={busy}
                              aria-label={`回應 ${e}`}
                              onClick={(ev) => {
                                ev.currentTarget.closest("details")?.removeAttribute("open");
                                if (!c.reactions.some((r) => r.emoji === e && r.userId === currentUserId)) call(`/api/comments/${c.id}/reactions`, "PUT", { emoji: e });
                              }}
                              className="rounded px-1 hover:bg-slate-100"
                            >
                              {e}
                            </button>
                          ))}
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
            {/* 專案成員都能留言（包含檢視者） */}
            <div className="space-y-2 border-t pt-3">
                <MentionTextarea
                  aria-label="新增留言"
                  value={newComment}
                  members={mentionable}
                  maxLength={LIMITS.comment}
                  onChange={setNewComment}
                  onKeyDown={ctrlEnter(addComment)}
                  rows={3}
                  placeholder="寫下留言…（輸入 @ 提及成員，支援 Markdown，Ctrl/⌘ + Enter 送出）"
                />
                <button
                  disabled={busy || !newComment.text.trim()}
                  onClick={addComment}
                  className="rounded bg-slate-900 px-4 py-1.5 text-sm text-white disabled:opacity-50"
                >
                  留言
                </button>
              </div>
          </section>
        </div>

        {/* 右：欄位與活動紀錄 */}
        <aside className="contents lg:block lg:w-72 lg:shrink-0 lg:space-y-4">
          <section className="order-2 space-y-3 rounded-lg border bg-white p-4 text-sm">
            <label className="block space-y-1">
              <span className="text-slate-500">狀態</span>
              <select disabled={!canEdit || busy} value={task.status} onChange={(e) => patch({ status: e.target.value })} className={field}>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-500">優先級</span>
              <select disabled={!canEdit || busy} value={task.priority} onChange={(e) => patch({ priority: e.target.value })} className={field}>
                {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-500">負責人</span>
              <select
                disabled={!canEdit || busy}
                value={task.assigneeId ?? ""}
                onChange={(e) => patch({ assigneeId: e.target.value || null })}
                className={field}
              >
                <option value="">（未指派）</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-500">截止日 {overdue && <span className="text-red-600">（逾期）</span>}</span>
              <input
                type="date"
                disabled={!canEdit || busy}
                value={task.dueDate ?? ""}
                onChange={(e) => patch({ dueDate: e.target.value || null })}
                className={field}
              />
              {canEdit && (
                <span className="flex flex-wrap gap-1 pt-1" data-testid="due-presets">
                  {["今天", "明天", "下週一"].map((w) => (
                    <button key={w} type="button" disabled={busy} onClick={() => patch({ dueDate: parseDateWord(w, todayLocal()) })} className="rounded border px-2 py-0.5 text-xs hover:bg-slate-50 disabled:opacity-50">
                      {w}
                    </button>
                  ))}
                </span>
              )}
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setNotice("已複製這個任務的連結");
                } catch {
                  setError("無法自動複製，請手動複製網址列");
                }
              }}
              className="block text-xs text-slate-500 hover:text-slate-900"
            >
              🔗 複製任務連結
            </button>
            <button
              type="button"
              data-testid="copy-md"
              onClick={async () => {
                const lines = [`## ${task.title}`, "", `- 狀態：${STATUS[task.status] ?? task.status}`, `- 優先級：${PRIORITY[task.priority] ?? task.priority}`];
                if (task.dueDate) lines.push(`- 截止日：${task.dueDate}`);
                if (task.description.trim()) lines.push("", task.description.trim());
                if (checklist.length) lines.push("", ...checklist.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`));
                try {
                  await navigator.clipboard.writeText(lines.join("\n"));
                  setNotice("已複製成 Markdown");
                } catch {
                  setError("無法自動複製");
                }
              }}
              className="block text-xs text-slate-500 hover:text-slate-900"
            >
              📋 複製為 Markdown
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={watching}
              onClick={() => call(`/api/tasks/${task.id}/watch`, watching ? "DELETE" : "PUT")}
              className={`w-full rounded border px-2 py-1.5 text-sm ${watching ? "border-blue-300 bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}
            >
              {watching ? "👁 已關注（點一下取消）" : "👁 關注這個任務"}
            </button>
            <label className="block space-y-1">
              <span className="text-slate-500">預估工時（小時）</span>
              <input
                type="number"
                min="0.25"
                max="1000"
                step="0.25"
                inputMode="decimal"
                placeholder="例如 2.5"
                disabled={!canEdit || busy}
                defaultValue={task.estimateHours ?? ""}
                key={task.estimateHours ?? "none"}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const n = v === "" ? null : Number(v);
                  if (n !== task.estimateHours) patch({ estimateHours: n });
                }}
                className={field}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-500">實際工時（小時）</span>
              <input
                type="number"
                min="0.25"
                max="1000"
                step="0.25"
                inputMode="decimal"
                placeholder="做完後填花了多久"
                disabled={!canEdit || busy}
                defaultValue={task.actualHours ?? ""}
                key={task.actualHours ?? "none"}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const n = v === "" ? null : Number(v);
                  if (n !== task.actualHours) patch({ actualHours: n });
                }}
                className={field}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-500">重複</span>
              <select disabled={!canEdit || busy} value={task.repeat} onChange={(e) => patch({ repeat: e.target.value })} className={field}>
                {REPEATS.map((k) => <option key={k} value={k}>{REPEAT_LABEL[k]}</option>)}
              </select>
              {task.repeat !== "none" && <span className="block text-xs text-slate-400">標成「完成」時，會自動建立下一次（截止日往後推）</span>}
            </label>
            {canEdit && (
              <button
                disabled={busy}
                onClick={async () => {
                  setError("");
                  setBusy(true);
                  const res = await fetch(`/api/tasks/${task.id}/duplicate`, { method: "POST" });
                  const json = await res.json().catch(() => ({}));
                  setBusy(false);
                  if (!res.ok) return setError(json.error ?? "複製失敗");
                  router.push(`/projects/${project.id}/tasks/${json.id}`);
                }}
                className="block text-xs text-slate-500 hover:text-slate-900 disabled:opacity-50"
              >
                複製任務
              </button>
            )}
            {canEdit && (
              <button
                disabled={busy}
                onClick={async () => {
                  const name = prompt("範本名稱（同名會覆蓋）", task.title.slice(0, 40));
                  if (!name?.trim()) return;
                  setError("");
                  setBusy(true);
                  const res = await fetch(`/api/projects/${project.id}/templates`, { method: "POST", body: JSON.stringify({ taskId: task.id, name }) });
                  const json = await res.json().catch(() => ({}));
                  setBusy(false);
                  if (!res.ok) return setError(json.error ?? "儲存範本失敗");
                  setNotice(`已存成範本「${json.name}」，回看板就能用它新增任務`);
                }}
                className="block text-xs text-slate-500 hover:text-slate-900 disabled:opacity-50"
              >
                另存為範本
              </button>
            )}
            {canEdit && (
              <button
                onClick={async () => {
                  if (!confirm("刪除這個任務？留言與紀錄也會一併刪除。")) return;
                  if (await call(`/api/tasks/${task.id}`, "DELETE")) router.push(`/projects/${project.id}`);
                }}
                className="text-xs text-slate-400 hover:text-red-600"
              >
                刪除任務
              </button>
            )}
          </section>

          <section className="order-7 space-y-2 rounded-lg border bg-white p-4">
            <h2 className="font-semibold">活動紀錄</h2>
            <ul className="space-y-2 text-sm" data-testid="activity">
              {activities.map((a) => (
                <li key={a.id}>
                  <span className="font-medium">{a.actor}</span> {describe(a)}
                  {a.viaAi && <span className="ml-1 rounded bg-violet-100 px-1 text-xs text-violet-700">透過 AI</span>}
                  <div><LocalTime iso={a.createdAt} /></div>
                </li>
              ))}
              {activities.length === 0 && <li className="text-slate-400">沒有紀錄</li>}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
