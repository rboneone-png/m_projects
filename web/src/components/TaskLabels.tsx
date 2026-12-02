"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { COLOR_NAME, LABEL_COLORS, labelStyle, type LabelInfo } from "@/lib/labelColors";

/** 任務的標籤：點標籤開關；編輯者可以直接新增專案標籤。檢視者只能看。 */
export default function TaskLabels({ projectId, taskId, all, selected, canEdit }: { projectId: string; taskId: string; all: LabelInfo[]; selected: string[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("blue");

  async function call(url: string, method: string, body: object) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, { method, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "發生錯誤");
        return null;
      }
      return json;
    } catch {
      setError("網路錯誤，請再試一次");
      return null;
    } finally {
      setBusy(false);
      router.refresh();
    }
  }
  const setIds = (ids: string[]) => call(`/api/tasks/${taskId}`, "PATCH", { labelIds: ids });
  const toggle = (id: string) => setIds(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const l = await call(`/api/projects/${projectId}/labels`, "POST", { name, color });
    if (l && (await setIds([...selected, l.id]))) setName("");
  };

  if (!canEdit && !selected.length) return null;
  return (
    <section className="space-y-2" aria-label="標籤">
      <h2 className="font-semibold">標籤</h2>
      <ul className="flex flex-wrap gap-1.5">
        {(canEdit ? all : all.filter((l) => selected.includes(l.id))).map((l) => {
          const on = selected.includes(l.id);
          return (
            <li key={l.id}>
              {canEdit ? (
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={on}
                  onClick={() => toggle(l.id)}
                  className={`rounded px-2 py-0.5 text-xs ${on ? labelStyle(l.color) + " ring-2 ring-slate-400" : "border bg-white text-slate-500 hover:bg-slate-50"}`}
                >
                  {on ? "✓ " : ""}{l.name}
                </button>
              ) : (
                <span className={`rounded px-2 py-0.5 text-xs ${labelStyle(l.color)}`}>{l.name}</span>
              )}
            </li>
          );
        })}
        {canEdit && all.length === 0 && <li className="text-xs text-slate-400">還沒有標籤，在下面新增第一個</li>}
      </ul>
      {canEdit && (
        <form onSubmit={create} className="flex flex-wrap gap-2" aria-label="新增標籤">
          <input aria-label="新標籤名稱" placeholder="新標籤，例如：前端" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1 text-sm" />
          <select aria-label="標籤顏色" value={color} onChange={(e) => setColor(e.target.value)} className="rounded border bg-white px-1 py-1 text-sm">
            {LABEL_COLORS.map((c) => <option key={c} value={c}>{COLOR_NAME[c]}</option>)}
          </select>
          <button disabled={busy || !name.trim()} className="rounded border px-2 py-1 text-sm hover:bg-slate-50 disabled:opacity-50">新增並套用</button>
        </form>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </section>
  );
}
