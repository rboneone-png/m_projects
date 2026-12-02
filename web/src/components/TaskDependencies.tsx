"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { isBlocked } from "@/lib/dependencies";

type Ref = { id: string; title: string; status: string };
const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };

/** 前置任務：這個任務要等哪些任務完成才能開始；下方列出被這個任務擋住的任務 */
export default function TaskDependencies({
  projectId, taskId, blockers, blocking, candidates, canEdit,
}: { projectId: string; taskId: string; blockers: Ref[]; blocking: Ref[]; candidates: Ref[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState("");

  async function save(ids: string[]) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ blockerIds: ids }) });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "發生錯誤");
      setPick("");
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  if (!canEdit && !blockers.length && !blocking.length) return null;
  const ids = blockers.map((b) => b.id);
  const options = candidates.filter((c) => c.id !== taskId && !ids.includes(c.id));
  const row = (t: Ref) => (
    <>
      <Link href={`/projects/${projectId}/tasks/${t.id}`} className={`hover:underline ${t.status === "done" ? "text-slate-400 line-through" : ""}`}>{t.title}</Link>
      <span className="ml-2 text-xs text-slate-500">{STATUS[t.status] ?? t.status}</span>
    </>
  );

  return (
    <section className="space-y-2" aria-label="相依任務">
      <h2 className="font-semibold">前置任務</h2>
      {blockers.length > 0 && isBlocked(blockers) && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="blocked-note">🔒 還有前置任務沒完成</p>}
      {blockers.length === 0 ? (
        <p className="text-sm text-slate-400">沒有前置任務</p>
      ) : (
        <ul className="space-y-1 text-sm" data-testid="blockers">
          {blockers.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2">
              <span>{row(b)}</span>
              {canEdit && <button disabled={busy} onClick={() => save(ids.filter((x) => x !== b.id))} aria-label={`移除前置任務「${b.title}」`} className="text-slate-400 hover:text-red-600">✕</button>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex gap-2">
          <select aria-label="新增前置任務" value={pick} disabled={busy || options.length === 0} onChange={(e) => e.target.value && save([...ids, e.target.value])} className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-sm">
            <option value="">{options.length ? "＋ 選一個要先完成的任務" : "沒有其他任務可選"}</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.title}（{STATUS[o.status] ?? o.status}）</option>)}
          </select>
        </div>
      )}
      {blocking.length > 0 && (
        <div className="space-y-1 pt-1">
          <h3 className="text-sm text-slate-500">這個任務擋住了</h3>
          <ul className="space-y-1 text-sm" data-testid="blocking">{blocking.map((b) => <li key={b.id}>{row(b)}</li>)}</ul>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </section>
  );
}
