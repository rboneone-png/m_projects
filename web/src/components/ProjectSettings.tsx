"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ShareLink from "./ShareLink";

const LIMITS = { name: 100, description: 1000 };

/** 專案設定（擁有者）：改名、描述，以及刪除專案（要輸入專案名稱確認） */
export default function ProjectSettings({
  project,
  taskCount,
  sharePath,
  archived: initialArchived,
}: {
  project: { id: string; name: string; description: string };
  archived: boolean;
  taskCount: number;
  sharePath: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [saved, setSaved] = useState(project);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [archived, setArchived] = useState(initialArchived);

  const dirty = name.trim() !== saved.name || description.trim() !== saved.description;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!name.trim()) return setError("專案名稱不能是空的");
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ name, description }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "儲存失敗");
      setSaved({ id: json.id, name: json.name, description: json.description });
      setName(json.name);
      setDescription(json.description);
      setNotice("已儲存");
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ archived: !archived }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "操作失敗");
      setArchived(!!json.archivedAt);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/duplicate`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "複製失敗");
      router.push(`/projects/${json.id}`);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "刪除失敗");
      router.replace("/");
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border bg-white px-3 py-2 text-sm";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">← {saved.name}</Link>
      </nav>
      <h1 className="text-2xl font-bold">⚙️ 專案設定</h1>
      {error && <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}

      <form onSubmit={save} className="space-y-3 rounded-lg border bg-white p-4">
        <label className="block space-y-1 text-sm">
          <span className="text-slate-500">專案名稱</span>
          <input aria-label="專案名稱" value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-500">描述（選填）</span>
          <textarea
            aria-label="專案描述"
            value={description}
            maxLength={LIMITS.description}
            rows={3}
            onChange={(e) => setDescription(e.target.value)}
            className={field}
          />
        </label>
        <div className="flex items-center gap-3">
          <button disabled={busy || !dirty} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">儲存</button>
          {notice && <span role="status" className="text-sm text-green-700">✓ {notice}</span>}
        </div>
      </form>

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="封存專案">
        <h2 className="font-semibold">{archived ? "📦 這個專案已封存" : "封存專案"}</h2>
        <p className="text-sm text-slate-600">
          封存後專案從首頁主清單與「我的任務」收起來（在首頁最下面的「已封存的專案」還找得到），到期提醒、自動週報、每日風險提醒都停止；資料完整保留，成員仍可查看，隨時可以取消封存。適合已經結束的專案。
        </p>
        <button onClick={toggleArchive} disabled={busy} className="rounded border px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">
          {archived ? "取消封存" : "封存這個專案"}
        </button>
      </section>

      <ShareLink projectId={project.id} initialPath={sharePath} />

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="複製專案">
        <h2 className="font-semibold">複製成新專案（當範本用）</h2>
        <p className="text-sm text-slate-600">
          複製標籤與全部 {taskCount} 個任務（含檢查清單、標籤、前置任務、重複設定）；任務會回到「待辦」，不帶負責人與截止日；不複製成員、留言、附件、AI 對話與週報。你會是新專案的擁有者。
        </p>
        <button onClick={duplicate} disabled={busy} className="rounded border px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">複製這個專案</button>
      </section>

      <section className="space-y-3 rounded-lg border border-red-200 bg-white p-4" aria-label="危險區">
        <h2 className="font-semibold text-red-700">刪除專案</h2>
        <p className="text-sm text-slate-600">
          會一併刪除這個專案的 {taskCount} 個任務、留言、附件、AI 對話與週報，<strong>無法復原</strong>。建議先到首頁備份資料（執行 backup.bat）。
        </p>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-500">
            輸入專案名稱「<span className="font-medium text-slate-900">{saved.name}</span>」確認
          </span>
          <input aria-label="輸入專案名稱確認刪除" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} />
        </label>
        <button
          onClick={remove}
          disabled={busy || confirm.trim() !== saved.name}
          className="rounded bg-red-600 px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          永久刪除這個專案
        </button>
      </section>
    </div>
  );
}
