"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Markdown from "@/components/Markdown";

const MAX = 1000;

/** 專案概述：顯示在專案標題右側；擁有者可以直接在這裡編輯（內容就是專案設定裡的「描述」，支援 Markdown） */
export default function ProjectOverview({ projectId, description, canEdit }: { projectId: string; description: string; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(description);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify({ description: text }) });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "儲存失敗");
    setEditing(false);
    router.refresh();
  };

  if (!description && !canEdit && !editing) return null;
  return (
    <section className="min-w-0 rounded-lg border bg-white p-3 text-sm lg:max-w-xl lg:flex-1" aria-label="專案概述" data-testid="project-overview">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="font-semibold">📝 專案概述</h2>
        {canEdit && !editing && (
          <button type="button" onClick={() => { setText(description); setEditing(true); }} className="text-xs text-blue-600 hover:underline">
            ✏️ {description ? "編輯" : "填寫"}
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX}
            rows={6}
            aria-label="專案概述內容"
            placeholder="這個專案在做什麼、目標、範圍、重要連結…（支援 Markdown）"
            className="w-full rounded border bg-white px-2 py-1.5"
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={save} disabled={busy} className="rounded bg-slate-900 px-3 py-1 text-white disabled:opacity-50">儲存</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded border px-3 py-1">取消</button>
            <span className="ml-auto text-xs text-slate-400">{text.length}/{MAX}</span>
          </div>
          {error && <p role="alert" className="text-red-600">{error}</p>}
        </div>
      ) : description ? (
        <div className="max-h-40 overflow-auto text-slate-600" data-testid="project-description"><Markdown>{description}</Markdown></div>
      ) : (
        <p className="text-slate-400">還沒有專案概述，點「填寫」簡單說明這個專案。</p>
      )}
    </section>
  );
}
