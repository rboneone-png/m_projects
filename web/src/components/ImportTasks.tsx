"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { title: string; status: string; priority: string; assigneeId: string | null; dueDate: string | null; labels: string[] };
type Preview = { tasks: Row[]; errors: { row: number; message: string }[]; warnings: { row: number; message: string }[]; newLabels: string[]; tooManyLabels: boolean };
const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIO: Record<string, string> = { low: "低", medium: "中", high: "高" };

/** 匯入任務：選 CSV → 預覽（哪些列會匯入、哪些有問題）→ 確認匯入 */
export default function ImportTasks({ projectId, projectName, members }: { projectId: string; projectName: string; members: { id: string; name: string }[] }) {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<{ created: number; skipped: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(body: object) {
    const res = await fetch(`/api/projects/${projectId}/import`, { method: "POST", body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "操作失敗");
    return json;
  }

  async function onFile(file: File | undefined) {
    setError("");
    setPreview(null);
    setDone(null);
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    try {
      const text = await file.text();
      setCsv(text);
      setPreview(await post({ csv: text, dryRun: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "讀取失敗");
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    setError("");
    setBusy(true);
    try {
      setDone(await post({ csv }));
      setPreview(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "匯入失敗");
    } finally {
      setBusy(false);
    }
  }

  const who = (id: string | null) => members.find((m) => m.id === id)?.name ?? "";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${projectId}`} className="hover:underline">← {projectName}</Link>
      </nav>
      <h1 className="text-2xl font-bold">⬆️ 匯入任務（CSV）</h1>
      <section className="space-y-2 rounded-lg border bg-white p-4 text-sm text-slate-600">
        <p>第一列是標題列，至少要有「標題」欄。可用的欄位（跟「匯出 CSV」的欄位一樣，所以匯出的檔案可以直接再匯入）：</p>
        <p className="font-mono text-xs">標題, 狀態（待辦／進行中／完成）, 優先級（低／中／高）, 負責人（成員名字或 Email）, 截止日（2027-03-05）, 標籤（用「、」分隔）, 描述</p>
        <p>一次最多 500 筆、約 1 MB。找不到的負責人會不指派；沒有的標籤會自動建立；有問題的列會略過並列出原因。匯入不會發通知。</p>
      </section>

      <label className="block space-y-1 text-sm">
        <span className="text-slate-500">選擇 CSV 檔案</span>
        <input type="file" accept=".csv,text/csv" aria-label="CSV 檔案" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} className="block w-full rounded border bg-white p-2" />
      </label>
      {error && <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}

      {preview && (
        <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="預覽">
          <h2 className="font-semibold">預覽：{fileName}</h2>
          <p data-testid="preview-summary" className="text-sm">
            可匯入 <strong>{preview.tasks.length}</strong> 筆
            {preview.errors.length > 0 && <>，<strong className="text-red-600">{preview.errors.length}</strong> 筆有問題（會略過）</>}
            {preview.newLabels.length > 0 && <>，會新增標籤：{preview.newLabels.join("、")}</>}
          </p>
          {preview.errors.length > 0 && (
            <ul className="space-y-0.5 text-sm text-red-700" data-testid="import-errors">
              {preview.errors.slice(0, 30).map((e, i) => <li key={i}>第 {e.row} 列：{e.message}</li>)}
              {preview.errors.length > 30 && <li>…還有 {preview.errors.length - 30} 筆</li>}
            </ul>
          )}
          {preview.warnings.length > 0 && (
            <ul className="space-y-0.5 text-sm text-amber-700" data-testid="import-warnings">
              {preview.warnings.slice(0, 30).map((e, i) => <li key={i}>第 {e.row} 列：{e.message}</li>)}
            </ul>
          )}
          {preview.tasks.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="preview-table">
                <thead className="text-xs text-slate-500">
                  <tr><th className="pr-3">標題</th><th className="pr-3">狀態</th><th className="pr-3">優先</th><th className="pr-3">負責人</th><th className="pr-3">截止日</th><th>標籤</th></tr>
                </thead>
                <tbody>
                  {preview.tasks.slice(0, 20).map((t, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-1 pr-3">{t.title}</td>
                      <td className="pr-3">{STATUS[t.status]}</td>
                      <td className="pr-3">{PRIO[t.priority]}</td>
                      <td className="pr-3">{who(t.assigneeId)}</td>
                      <td className="pr-3">{t.dueDate}</td>
                      <td>{t.labels.join("、")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.tasks.length > 20 && <p className="pt-1 text-xs text-slate-500">只顯示前 20 筆</p>}
            </div>
          )}
          <button onClick={doImport} disabled={busy || preview.tasks.length === 0 || preview.tooManyLabels} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
            匯入 {preview.tasks.length} 筆任務
          </button>
          {preview.tooManyLabels && <p className="text-sm text-red-600">匯入後標籤會超過專案上限（30 個），請減少標籤種類。</p>}
        </section>
      )}

      {done && (
        <div role="status" className="rounded bg-green-50 px-3 py-3 text-sm text-green-800">
          ✓ 已匯入 {done.created} 筆任務{done.skipped > 0 && `，略過 ${done.skipped} 筆有問題的列`}。{" "}
          <Link href={`/projects/${projectId}`} className="font-medium underline">回到看板</Link>
        </div>
      )}
    </div>
  );
}
