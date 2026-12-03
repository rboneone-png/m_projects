"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Result = { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean };
export default function MechData() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (dryRun: boolean) => {
    setError(""); setBusy(true);
    const r = await fetch("/api/mech/import", { method: "POST", body: JSON.stringify({ csv, dryRun }) });
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setError(j.error ?? "匯入失敗");
    setRes(j);
    if (!dryRun) { setCsv(""); router.refresh(); }
  };
  return (
    <div className="space-y-4" data-testid="mech-data">
      <section className="rounded-lg border bg-white p-4" aria-label="匯出">
        <h2 className="mb-2 font-semibold">匯出 CSV</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          <a href="/api/mech/export?type=projects" className="rounded border px-3 py-1.5 hover:bg-slate-50">⬇️ 專案清單</a>
          <a href="/api/mech/export?type=changes" className="rounded border px-3 py-1.5 hover:bg-slate-50">⬇️ 變更單清單</a>
        </div>
        <p className="mt-2 text-xs text-slate-500">檔案為 UTF-8（含 BOM），Excel 可直接開啟。</p>
      </section>
      <section className="rounded-lg border bg-white p-4" aria-label="匯入">
        <h2 className="mb-1 font-semibold">匯入專案（CSV）</h2>
        <p className="mb-2 text-xs text-slate-500">欄位：專案編號、專案名稱（必填）、等級（A/B/C）、階段（名稱或代號）、狀態、PM、負責人、開始日、預計完成日、備註。專案編號已存在就更新基本欄位，不存在就新增；沒填編號則自動編號。可從 Excel 直接複製貼上，或選擇檔案。</p>
        <input type="file" accept=".csv,.tsv,.txt" aria-label="選擇檔案" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="mb-2 block text-sm" />
        <textarea aria-label="CSV 內容" value={csv} onChange={(e) => setCsv(e.target.value)} rows={8} placeholder="專案編號,專案名稱,等級,階段,狀態,PM,負責人,開始日,預計完成日,備註" className="w-full rounded border px-2 py-1 font-mono text-sm" />
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={busy || !csv.trim()} onClick={() => run(true)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">預覽</button>
          <button type="button" disabled={busy || !csv.trim()} onClick={() => run(false)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">匯入</button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">⚠️ {error}</p>}
        {res && (
          <div role="status" className="mt-2 text-sm" data-testid="import-result">
            {res.dryRun ? "預覽：" : "已匯入："}新增 {res.created}、更新 {res.updated}、略過 {res.errors.length}
            {res.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-700">{res.errors.map((e, i) => <li key={i}>第 {e.row} 列：{e.message}</li>)}</ul>}
          </div>
        )}
      </section>
    </div>
  );
}
