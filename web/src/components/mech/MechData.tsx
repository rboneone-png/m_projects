"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Result = { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean };
export default function MechData({ admin }: { admin: boolean }) {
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
  const [json, setJson] = useState("");
  const [lres, setLres] = useState<{ projects: number; changes: number; people: number; skipped: number; errors: string[]; dryRun: boolean } | null>(null);
  const [lerr, setLerr] = useState("");
  const runLegacy = async (dryRun: boolean) => {
    setLerr(""); setBusy(true);
    let data: unknown;
    try { data = JSON.parse(json); } catch { setBusy(false); return setLerr("這不是有效的 JSON"); }
    const r = await fetch("/api/mech/import-legacy", { method: "POST", body: JSON.stringify({ data, dryRun }) });
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setLerr(j.error ?? "匯入失敗");
    setLres(j);
    if (!dryRun) { setJson(""); router.refresh(); }
  };
  return (
    <div className="space-y-4" data-testid="mech-data">
      <section className="rounded-lg border bg-white p-4" aria-label="匯出">
        <h2 className="mb-2 font-semibold">匯出 CSV</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          <a href="/api/mech/export?type=projects" className="rounded border px-3 py-1.5 hover:bg-slate-50">⬇️ 專案清單</a>
          <a href="/api/mech/export?type=changes" className="rounded border px-3 py-1.5 hover:bg-slate-50">⬇️ 變更單清單</a>
        </div>
        <p className="mt-2 text-xs text-slate-500">檔案為 UTF-8（含 BOM），Excel 可直接開啟。只會匯出你看得到的專案。</p>
      </section>
      {!admin && <p className="rounded-lg border bg-white p-4 text-sm text-slate-500" data-testid="import-admin-only">匯入（CSV 與原看板備份）只有管理者能使用。</p>}
      {admin && <>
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
      <section className="rounded-lg border bg-white p-4" aria-label="匯入舊版備份">
        <h2 className="mb-1 font-semibold">匯入原看板備份（JSON）</h2>
        <p className="mb-2 text-xs text-slate-500">在原「機構件專案看板」的「匯入匯出」頁按「匯出備份」取得 JSON 檔，貼上或選檔即可。專案、檢核項目（含已完成與證據）、關卡簽核、紀錄、變更單與人員都會帶過來；編號已存在的會略過，不會覆蓋。原看板的關卡與模板設定不會匯入（請在「設定」調整）。</p>
        <input type="file" accept=".json,.txt" aria-label="選擇備份檔" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setJson(await f.text()); }} className="mb-2 block text-sm" />
        <textarea aria-label="備份 JSON" value={json} onChange={(e) => setJson(e.target.value)} rows={5} className="w-full rounded border px-2 py-1 font-mono text-sm" />
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={busy || !json.trim()} onClick={() => runLegacy(true)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">預覽備份</button>
          <button type="button" disabled={busy || !json.trim()} onClick={() => runLegacy(false)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">匯入備份</button>
        </div>
        {lerr && <p role="alert" className="mt-2 text-sm text-red-700">⚠️ {lerr}</p>}
        {lres && (
          <div role="status" className="mt-2 text-sm" data-testid="legacy-result">
            {lres.dryRun ? "預覽：" : "已匯入："}專案 {lres.projects}、變更單 {lres.changes}、未對應使用者的姓名 {lres.people}、略過（已存在）{lres.skipped}
            {lres.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-700">{lres.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        )}
      </section>
      </>}
    </div>
  );
}
