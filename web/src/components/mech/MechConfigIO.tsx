"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Result = { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean };

/** 關卡與檢核模板的匯入／匯出（CSV）；只有管理者看得到 */
export default function MechConfigIO() {
  const router = useRouter();
  const [type, setType] = useState<"stages" | "templates">("templates");
  const [mode, setMode] = useState<"replace" | "append">("replace");
  const [csv, setCsv] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (dryRun: boolean) => {
    setError("");
    setBusy(true);
    const r = await fetch("/api/mech/config-io", { method: "POST", body: JSON.stringify({ type, csv, mode, dryRun }) });
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setError(j.error ?? "匯入失敗");
    setRes(j);
    if (!dryRun) {
      setCsv("");
      router.refresh();
    }
  };
  const btn = "rounded border px-3 py-1.5 hover:bg-slate-50";
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="關卡與模板匯入匯出" data-testid="config-io">
      <h2 className="font-semibold">匯入／匯出關卡與檢核模板（CSV）</h2>
      <div className="flex flex-wrap gap-2 text-sm">
        <a href="/api/mech/config-io?type=stages" download className={btn}>⬇️ 匯出關卡</a>
        <a href="/api/mech/config-io?type=templates" download className={btn}>⬇️ 匯出檢核模板</a>
      </div>
      <p className="text-xs text-slate-500">
        可在 Excel 編輯後匯入。<strong>關卡</strong>以「代號」比對：有就更新，沒有就加在最後（不會刪除或重排，也不會動既有專案）。簽核單位、前置關卡用「、」分隔，前置關卡填代號。
        <strong>檢核模板</strong>的「關卡」欄填關卡代號或名稱；「取代全部」會先清掉現有模板；模板只影響之後新建的專案，既有專案不變。
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label>匯入內容
          <select aria-label="匯入類型" value={type} onChange={(e) => setType(e.target.value as "stages" | "templates")} className="ml-1 rounded border bg-white px-2 py-1">
            <option value="templates">檢核模板</option>
            <option value="stages">關卡</option>
          </select>
        </label>
        {type === "templates" && (
          <label>方式
            <select aria-label="匯入方式" value={mode} onChange={(e) => setMode(e.target.value as "replace" | "append")} className="ml-1 rounded border bg-white px-2 py-1">
              <option value="replace">取代全部模板</option>
              <option value="append">新增到現有模板後面</option>
            </select>
          </label>
        )}
      </div>
      <input type="file" accept=".csv,.tsv,.txt" aria-label="選擇設定 CSV 檔" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="block text-sm" />
      <textarea aria-label="設定 CSV 內容" value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} className="w-full rounded border px-2 py-1 font-mono text-sm" placeholder={type === "stages" ? "代號,名稱,關卡檢查點,目標,通過條件,簽核單位,預設天數,前置關卡" : "關卡,群組,檢核項目,部門,必要,適用等級"} />
      <div className="flex gap-2">
        <button type="button" disabled={busy || !csv.trim()} onClick={() => run(true)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">預覽</button>
        <button type="button" disabled={busy || !csv.trim()} onClick={() => run(false)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">匯入</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">⚠️ {error}</p>}
      {res && (
        <div role="status" data-testid="config-io-result" className="text-sm">
          {res.dryRun ? "預覽：" : "已匯入："}新增 {res.created}、更新 {res.updated}、略過 {res.errors.length}
          {res.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-700">{res.errors.map((e, i) => <li key={i}>第 {e.row} 列：{e.message}</li>)}</ul>}
        </div>
      )}
    </section>
  );
}
