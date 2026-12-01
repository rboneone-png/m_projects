"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export type ChecklistItem = { id: string; text: string; done: boolean };

const MAX_TEXT = 200;

/**
 * 任務檢查清單：編輯者可新增（可一次貼多行）、勾選、改字、刪除、上下移動；檢視者只能看。
 * 勾選採「先更新畫面、失敗再還原」，操作後重新載入頁面資料（含活動紀錄）。
 */
export default function Checklist({ taskId, items: initial, canEdit }: { taskId: string; items: ChecklistItem[]; canEdit: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setItems(initial), [initial]);

  async function call(url: string, method: string, body?: object) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
      if (!res.ok) {
        setError((await res.json().catch(() => ({}))).error ?? "發生錯誤");
        return false;
      }
      return true;
    } catch {
      setError("網路錯誤，請再試一次");
      return false;
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  const add = async () => {
    // 貼上多行時每行一個項目
    const lines = draft.split("\n").map((l) => l.replace(/^\s*(?:[-*]\s*(?:\[[ xX]\]\s*)?|\d+[.)]\s*)/, "").trim()).filter(Boolean);
    if (!lines.length || busy) return;
    if (await call(`/api/tasks/${taskId}/checklist`, "POST", { items: lines })) setDraft("");
  };

  const toggle = async (it: ChecklistItem) => {
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, done: !it.done } : x)));
    if (!(await call(`/api/checklist/${it.id}`, "PATCH", { done: !it.done })))
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, done: it.done } : x)));
  };

  const saveEdit = async () => {
    if (!editing) return;
    const text = editing.text.trim();
    const original = items.find((x) => x.id === editing.id);
    if (!text || text === original?.text) return setEditing(null);
    if (await call(`/api/checklist/${editing.id}`, "PATCH", { text })) setEditing(null);
  };

  const move = async (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setItems(next);
    if (!(await call(`/api/tasks/${taskId}/checklist/reorder`, "POST", { ids: next.map((x) => x.id) }))) setItems(items);
  };

  const done = items.filter((x) => x.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="檢查清單">
      <div className="flex items-center gap-3">
        <h2 className="font-semibold">檢查清單</h2>
        {items.length > 0 && (
          <>
            <span className="text-sm text-slate-500" data-testid="checklist-progress">
              {done}/{items.length}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="完成度">
              <div className={`h-full ${pct === 100 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${pct}%` }} />
            </div>
          </>
        )}
      </div>
      {error && <p className="text-sm text-red-600">⚠️ {error}</p>}
      {items.length === 0 && <p className="text-sm text-slate-400">{canEdit ? "把任務拆成幾個小步驟吧" : "沒有項目"}</p>}

      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={it.id} data-testid="checklist-item" className="group flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={it.done}
              disabled={!canEdit}
              onChange={() => toggle(it)}
              aria-label={it.text}
              className="h-4 w-4 shrink-0"
            />
            {editing?.id === it.id ? (
              <input
                autoFocus
                aria-label="編輯項目"
                value={editing.text}
                maxLength={MAX_TEXT}
                onChange={(e) => setEditing({ id: it.id, text: e.target.value })}
                onBlur={saveEdit}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) saveEdit();
                  if (e.key === "Escape") setEditing(null);
                }}
                className="flex-1 rounded border px-2 py-0.5"
              />
            ) : (
              <span
                data-testid="checklist-text"
                onClick={() => canEdit && setEditing({ id: it.id, text: it.text })}
                className={`flex-1 break-words ${it.done ? "text-slate-400 line-through" : ""} ${canEdit ? "cursor-text" : ""}`}
              >
                {it.text}
              </span>
            )}
            {canEdit && editing?.id !== it.id && (
              <span className="flex gap-1 text-xs text-slate-400 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                <button disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`上移「${it.text}」`} className="hover:text-slate-900 disabled:opacity-30">↑</button>
                <button disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} aria-label={`下移「${it.text}」`} className="hover:text-slate-900 disabled:opacity-30">↓</button>
                <button disabled={busy} onClick={() => call(`/api/checklist/${it.id}`, "DELETE")} aria-label={`刪除「${it.text}」`} className="hover:text-red-600">✕</button>
              </span>
            )}
          </li>
        ))}
      </ul>

      {canEdit && (
        <div className="flex gap-2">
          <textarea
            aria-label="新增項目"
            value={draft}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add();
              }
            }}
            placeholder="新增項目（Enter 送出；貼上多行會拆成多個項目）"
            className="flex-1 resize-none rounded border px-2 py-1 text-sm"
          />
          <button disabled={busy || !draft.trim()} onClick={add} className="rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-50">
            新增
          </button>
        </div>
      )}
    </section>
  );
}
