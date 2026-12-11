"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ShareLink from "./ShareLink";
import { PROJECT_COLORS } from "@/lib/projectColors";

const LIMITS = { name: 100, description: 1000 };

/** 專案設定（擁有者）：改名、描述，以及刪除專案（要輸入專案名稱確認） */
export default function ProjectSettings({
  project,
  taskCount,
  sharePath,
  archived: initialArchived,
  industry: initialIndustry,
  industries,
  wipLimit: initialWip,
  color: initialColor,
}: {
  project: { id: string; name: string; description: string };
  industry: string;
  industries: string[];
  archived: boolean;
  wipLimit: number | null;
  color: string | null;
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
  const [industry, setIndustry] = useState(initialIndustry);

  const [color, setColor] = useState(initialColor);
  const pickColor = async (key: string | null) => {
    setError("");
    const prev = color;
    setColor(key);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ color: key }) });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setColor(prev);
      setError("儲存顏色失敗");
    }
  };

  const [wip, setWip] = useState(initialWip === null ? "" : String(initialWip));
  const saveWip = async () => {
    setError("");
    setNotice("");
    const n = wip.trim() === "" ? null : Number(wip);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ wipLimit: n }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "儲存失敗");
      setNotice(json.wipLimit === null ? "已取消進行中上限" : `進行中上限設為 ${json.wipLimit}`);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const [cleanDays, setCleanDays] = useState(90);
  const [cleanCount, setCleanCount] = useState<number | null>(null);
  const cleanup = async (dryRun: boolean) => {
    if (!dryRun && !window.confirm(`永久刪除 ${cleanCount} 個已完成超過 ${cleanDays} 天的任務（含留言與附件）？無法復原。`)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/cleanup`, { method: "POST", body: JSON.stringify({ days: cleanDays, dryRun }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "清除失敗");
      if (dryRun) return setCleanCount(json.count);
      setCleanCount(null);
      setNotice(`已刪除 ${json.count} 個任務`);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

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
          <span className="text-slate-500">描述（選填，支援 Markdown）</span>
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

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="專案產業">
        <h2 className="font-semibold">產業</h2>
        <select
          aria-label="專案產業"
          value={industry}
          onChange={async (e) => {
            const v = e.target.value;
            setError("");
            const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ industry: v }) });
            if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "儲存失敗");
            setIndustry(v);
            router.refresh();
          }}
          className={field}
        >
          <option value="">不指定</option>
          {[...new Set([...(industry ? [industry] : []), ...industries])].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <p className="text-xs text-slate-500">清單在左側選單「🛠️ 設定」維護。</p>
      </section>

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="專案顏色">
        <h2 className="font-semibold">專案顏色</h2>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="選擇專案顏色">
          <button type="button" role="radio" aria-checked={color === null} aria-label="無顏色" onClick={() => pickColor(null)} className={`h-7 rounded border px-2 text-xs ${color === null ? "ring-2 ring-slate-900" : ""}`}>無</button>
          {Object.entries(PROJECT_COLORS).map(([key, c]) => (
            <button key={key} type="button" role="radio" aria-checked={color === key} aria-label={`顏色${c.label}`} onClick={() => pickColor(key)} style={{ backgroundColor: c.hex }} className={`h-7 w-7 rounded-full ${color === key ? "ring-2 ring-slate-900 ring-offset-2" : ""}`} />
          ))}
        </div>
      </section>

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="進行中上限">
        <h2 className="font-semibold">進行中任務上限（WIP）</h2>
        <p className="text-sm text-slate-600">同時進行的任務太多容易都做不完。設定上限後，看板「進行中」欄超過就會變紅提醒（只提醒，不會擋住操作）。留空＝不限制。</p>
        <div className="flex items-center gap-2 text-sm">
          <input aria-label="進行中上限" type="number" min={1} max={999} value={wip} onChange={(e) => setWip(e.target.value)} className="w-24 rounded border px-2 py-1" />
          <button onClick={saveWip} disabled={busy} className="rounded border px-3 py-1 hover:bg-slate-50 disabled:opacity-50">套用上限</button>
        </div>
      </section>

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

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="清除舊的已完成任務">
        <h2 className="font-semibold">清除舊的已完成任務</h2>
        <p className="text-sm text-slate-600">
          任務太多、看板變慢時，可以把「已完成超過一段時間」的任務連同留言與附件永久刪除，<strong>無法復原</strong>。建議先到專案頁按「💾 備份 JSON」。
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            已完成超過
            <select aria-label="已完成超過幾天" value={cleanDays} onChange={(e) => { setCleanDays(Number(e.target.value)); setCleanCount(null); }} className="rounded border bg-white px-2 py-1">
              {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{d} 天</option>)}
            </select>
          </label>
          <button onClick={() => cleanup(true)} disabled={busy} className="rounded border px-3 py-1 hover:bg-slate-50 disabled:opacity-50">預覽數量</button>
          {cleanCount !== null && (
            <>
              <span data-testid="cleanup-count">會刪除 {cleanCount} 個任務</span>
              {cleanCount > 0 && <button onClick={() => cleanup(false)} disabled={busy} className="rounded border border-red-300 px-3 py-1 text-red-700 hover:bg-red-50 disabled:opacity-50">永久刪除</button>}
            </>
          )}
        </div>
      </section>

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
