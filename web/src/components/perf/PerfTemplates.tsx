"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type TplRow = { id: string; name: string; itemCount: number; weightSum: number; reviewCount: number };
type Item = { id: string; dimension: string; name: string; weight: number; criteria: string; source: string; rater: string; std5: string; std3: string; std1: string };
type Detail = { id: string; name: string; grades: { min: number; label: string }[]; reviewCount: number; items: Item[] };
type ImportRes = { added: number; updated: number; deleted: number; errors: { row: number; message: string }[]; weightSum: number; dryRun: boolean };
const inp = "w-full rounded border bg-white px-1.5 py-1 text-sm";
const pct = (w: number) => Math.round(w * 100 * 10000) / 10000;
const TEXT: [keyof Item, string][] = [["criteria", "評核標準說明"], ["source", "資料來源"], ["rater", "評核人"], ["std5", "5分標準（優）"], ["std3", "3分標準（符合）"], ["std1", "1分標準（差）"]];

/** 評核項目管理（績效管理者）：多個範本、項目可新增／修改／排序／刪除、佔比合計檢查、等第對照、CSV 匯入匯出 */
export default function PerfTemplates() {
  const [list, setList] = useState<TplRow[] | null>(null);
  const [sel, setSel] = useState("");
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newName, setNewName] = useState("");
  const [name, setName] = useState("");
  const [grades, setGrades] = useState<{ min: string; label: string }[]>([]);
  const [add, setAdd] = useState({ dimension: "", name: "", weight: "" });
  const [imp, setImp] = useState<{ csv: string; res: ImportRes | null; replace: boolean }>({ csv: "", res: null, replace: false });
  const fileRef = useRef<HTMLInputElement>(null);

  const call = async (method: string, url: string, body?: object) => {
    setError("");
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error ?? "發生錯誤");
    return j;
  };
  const run = async <T,>(f: () => Promise<T>) => {
    try { return await f(); } catch (e) { setError(e instanceof Error ? e.message : "發生錯誤"); }
  };
  const loadList = useCallback(async () => {
    const res = await fetch("/api/perf/templates");
    const l: TplRow[] = res.ok ? await res.json() : [];
    setList(l);
    setSel((s) => (l.some((t) => t.id === s) ? s : (l[0]?.id ?? "")));
  }, []);
  const loadDetail = useCallback(async (id: string) => {
    if (!id) return setD(null);
    const res = await fetch(`/api/perf/templates/${id}`);
    if (!res.ok) return setD(null);
    const j: Detail = await res.json();
    setD(j);
    setName(j.name);
    setGrades(j.grades.map((g) => ({ min: String(g.min), label: g.label })));
  }, []);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadDetail(sel); }, [sel, loadDetail]);
  const refresh = async () => { await loadList(); await loadDetail(sel); };

  const patchItem = (id: string, body: object) => run(async () => { await call("PATCH", `/api/perf/templates/${sel}/items/${id}`, body); await refresh(); });
  const weightSum = (d?.items ?? []).reduce((n, i) => n + i.weight, 0);
  const ok = Math.abs(weightSum - 1) < 0.00005;

  const preview = async (csv: string, replace: boolean) => {
    const res = await run(() => call("POST", `/api/perf/templates/${sel}/import`, { csv, dryRun: true, replace }));
    setImp({ csv, res: res ?? null, replace });
  };
  const doImport = () => run(async () => {
    const res = await call("POST", `/api/perf/templates/${sel}/import`, { csv: imp.csv, dryRun: false, replace: imp.replace });
    setImp({ csv: "", res: null, replace: false });
    setNotice(`已匯入：新增 ${res.added}、更新 ${res.updated}${res.deleted ? `、刪除 ${res.deleted}` : ""} 個項目`);
    await refresh();
  });
  const dims = [...new Set((d?.items ?? []).map((i) => i.dimension))];

  return (
    <div className="space-y-4" data-testid="perf-templates">
      {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</p>}
      {notice && <p role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">✓ {notice}</p>}

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="評核範本">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">評核範本</h2>
          {list && list.length > 0 && (
            <select aria-label="選擇範本" value={sel} onChange={(e) => { setNotice(""); setSel(e.target.value); }} className="rounded border bg-white px-2 py-1.5 text-sm">
              {list.map((t) => <option key={t.id} value={t.id}>{t.name}（{t.itemCount} 項）</option>)}
            </select>
          )}
          <form className="ml-auto flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!newName.trim()) return; const r = await run(() => call("POST", "/api/perf/templates", { name: newName })); if (r) { setNewName(""); await loadList(); setSel(r.id); } }}>
            <input aria-label="新範本名稱" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="新增範本，例如：品保工程師" className="w-52 rounded border px-2 py-1.5 text-sm" />
            <button className="rounded border px-3 py-1.5 text-sm hover:bg-slate-50">新增範本</button>
          </form>
        </div>
        {list && list.length === 0 && (
          <div className="rounded bg-slate-50 p-3 text-sm">
            <p>還沒有範本。可以一鍵載入「機構研發績效評核表」的三份範本（機構設計工程師／研發主管／研發經理，共 70 個項目與等第對照），之後都能再修改。</p>
            <button type="button" onClick={() => run(async () => { const r = await call("POST", "/api/perf/templates/defaults"); setNotice(`已載入 ${r.created.length} 份預設範本`); await loadList(); })} className="mt-2 rounded bg-slate-900 px-4 py-1.5 text-white">載入預設範本</button>
          </div>
        )}
        {list && list.length > 0 && (
          <div className="text-xs text-slate-500">
            <button type="button" onClick={() => run(async () => { const r = await call("POST", "/api/perf/templates/defaults"); setNotice(r.created.length ? `已載入 ${r.created.join("、")}` : "預設範本都已存在，沒有變動"); await loadList(); })} className="text-blue-600 hover:underline">補載入預設範本</button>
            （名稱已存在的不會被覆蓋）
          </div>
        )}
      </section>

      {d && (
        <>
          <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="範本設定">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm text-slate-500">範本名稱
                <input aria-label="範本名稱" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== d.name && run(async () => { await call("PATCH", `/api/perf/templates/${d.id}`, { name }); await refresh(); })} className="ml-2 w-56 rounded border px-2 py-1 text-sm text-slate-900" />
              </label>
              <span className={`text-sm ${ok ? "text-green-700" : "text-red-600"}`} data-testid="tpl-weight">佔比合計 {pct(weightSum)}% {ok ? "✔" : "⚠ 不等於 100%"}</span>
              <span className="ml-auto flex flex-wrap gap-2 text-sm">
                <a href={`/api/perf/templates/${d.id}/export`} className="rounded border px-2 py-1 hover:bg-slate-50">⬇️ 匯出項目 CSV</a>
                <button type="button" onClick={() => fileRef.current?.click()} className="rounded border px-2 py-1 hover:bg-slate-50">⬆️ 匯入項目 CSV</button>
                <input ref={fileRef} type="file" accept=".csv,text/csv" hidden aria-label="評核項目 CSV 檔案" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setNotice(""); await preview(await f.text(), imp.replace); } }} />
                {confirmable(d) ? <DeleteTpl onDelete={() => run(async () => { await call("DELETE", `/api/perf/templates/${d.id}`); await loadList(); })} /> : <span className="px-2 py-1 text-xs text-slate-400" title="已有評核用到，不能刪除">有 {d.reviewCount} 份評核在用</span>}
              </span>
            </div>

            {imp.res && (
              <div className="space-y-2 rounded border border-blue-200 bg-blue-50 p-3 text-sm" data-testid="perf-import">
                <div className="font-semibold">匯入預覽</div>
                <p>新增 {imp.res.added} 個、更新 {imp.res.updated} 個{imp.res.deleted > 0 && <span className="text-red-600">、刪除 {imp.res.deleted} 個</span>}；匯入後佔比合計 {pct(imp.res.weightSum)}%{Math.abs(imp.res.weightSum - 1) > 0.00005 && <span className="text-amber-700">（不等於 100%，匯入後請再調整）</span>}</p>
                {imp.res.errors.length > 0 && <ul className="text-red-600">{imp.res.errors.map((e) => <li key={e.row}>第 {e.row} 列：{e.message}（這列會略過）</li>)}</ul>}
                <label className="flex items-center gap-2"><input type="checkbox" checked={imp.replace} onChange={(e) => preview(imp.csv, e.target.checked)} />取代全部：不在檔案裡的項目會被刪除（已填的分數一併消失）</label>
                <div className="flex gap-2">
                  <button type="button" onClick={doImport} disabled={imp.res.added + imp.res.updated === 0 && imp.res.deleted === 0} className="rounded bg-slate-900 px-4 py-1.5 text-white disabled:opacity-50">確認匯入</button>
                  <button type="button" onClick={() => setImp({ csv: "", res: null, replace: false })} className="rounded border bg-white px-4 py-1.5">取消</button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="評核項目">
                <thead><tr className="whitespace-nowrap text-left text-xs text-slate-500"><th className="py-1">順序</th><th>構面</th><th>評核項目</th><th className="w-20">佔比(%)</th>{TEXT.map(([, l]) => <th key={l}>{l}</th>)}<th /></tr></thead>
                <tbody>
                  {d.items.map((i, idx) => (
                    <tr key={i.id} className="border-t align-top" data-item={i.name}>
                      <td className="whitespace-nowrap py-1">
                        <button type="button" disabled={idx === 0} onClick={() => patchItem(i.id, { move: "up" })} aria-label={`上移 ${i.name}`} className="px-1 disabled:opacity-30">▲</button>
                        <button type="button" disabled={idx === d.items.length - 1} onClick={() => patchItem(i.id, { move: "down" })} aria-label={`下移 ${i.name}`} className="px-1 disabled:opacity-30">▼</button>
                      </td>
                      <Cell value={i.dimension} label={`構面 ${i.name}`} onSave={(v) => patchItem(i.id, { dimension: v })} list="perf-dims" />
                      <Cell value={i.name} label={`項目名稱 ${i.name}`} onSave={(v) => patchItem(i.id, { name: v })} />
                      <Cell value={String(pct(i.weight))} label={`佔比 ${i.name}`} onSave={(v) => { const n = Number(v); if (!Number.isFinite(n)) return setError("佔比要是數字（%）"); return patchItem(i.id, { weight: n / 100 }); }} number />
                      {TEXT.map(([k, l]) => <Cell key={k} value={String(i[k])} label={`${l} ${i.name}`} onSave={(v) => patchItem(i.id, { [k]: v })} />)}
                      <td><button type="button" onClick={() => run(async () => { await call("DELETE", `/api/perf/templates/${d.id}/items/${i.id}`); await refresh(); })} aria-label={`刪除項目 ${i.name}`} className="text-red-600 hover:underline">刪除</button></td>
                    </tr>
                  ))}
                  {d.items.length === 0 && <tr><td colSpan={11} className="py-3 text-center text-slate-400">還沒有項目，從下面新增，或匯入 CSV</td></tr>}
                </tbody>
              </table>
              <datalist id="perf-dims">{dims.map((x) => <option key={x} value={x} />)}</datalist>
            </div>

            <form className="flex flex-wrap items-end gap-2 rounded bg-slate-50 p-2 text-sm" aria-label="新增評核項目" onSubmit={async (e) => { e.preventDefault(); const w = Number(add.weight); if (!Number.isFinite(w)) return setError("佔比要是數字（%）"); const r = await run(() => call("POST", `/api/perf/templates/${d.id}/items`, { dimension: add.dimension, name: add.name, weight: w / 100 })); if (r) { setAdd({ dimension: add.dimension, name: "", weight: "" }); await refresh(); } }}>
              <label className="text-xs text-slate-500">構面<input required aria-label="新項目構面" list="perf-dims" value={add.dimension} onChange={(e) => setAdd({ ...add, dimension: e.target.value })} className={`${inp} block w-44`} /></label>
              <label className="text-xs text-slate-500">評核項目<input required aria-label="新項目名稱" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} className={`${inp} block w-56`} /></label>
              <label className="text-xs text-slate-500">佔比(%)<input required aria-label="新項目佔比" inputMode="decimal" value={add.weight} onChange={(e) => setAdd({ ...add, weight: e.target.value })} className={`${inp} block w-20`} /></label>
              <button className="rounded bg-slate-900 px-4 py-1.5 text-white">新增項目</button>
              <span className="text-xs text-slate-400">其他欄位（標準說明、5/3/1 分標準…）新增後直接在表格裡填</span>
            </form>
          </section>

          <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="等第對照">
            <h2 className="font-semibold">等第對照</h2>
            <p className="text-xs text-slate-500">綜合得分（滿分 100）達到「分數下限」就是該等第；最低一列要是 0。</p>
            <div className="space-y-1">
              {grades.map((g, n) => (
                <div key={n} className="flex items-center gap-2 text-sm" data-grade={g.label}>
                  <input aria-label={`等第下限 ${n + 1}`} inputMode="decimal" value={g.min} onChange={(e) => setGrades(grades.map((x, k) => (k === n ? { ...x, min: e.target.value } : x)))} className="w-20 rounded border px-2 py-1" />
                  <span>分以上 →</span>
                  <input aria-label={`等第名稱 ${n + 1}`} value={g.label} maxLength={30} onChange={(e) => setGrades(grades.map((x, k) => (k === n ? { ...x, label: e.target.value } : x)))} className="w-44 rounded border px-2 py-1" />
                  <button type="button" onClick={() => setGrades(grades.filter((_, k) => k !== n))} className="text-red-600 hover:underline" aria-label={`刪除等第 ${n + 1}`}>刪除</button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 text-sm">
              <button type="button" onClick={() => setGrades([...grades, { min: "", label: "" }])} className="rounded border px-3 py-1 hover:bg-slate-50">＋ 新增等第</button>
              <button type="button" onClick={() => run(async () => { await call("PATCH", `/api/perf/templates/${d.id}`, { grades: grades.map((g) => ({ min: Number(g.min), label: g.label })) }); setNotice("等第已儲存"); await refresh(); })} className="rounded bg-slate-900 px-4 py-1 text-white">儲存等第</button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

const confirmable = (d: Detail) => d.reviewCount === 0;

function DeleteTpl({ onDelete }: { onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <span className="flex items-center gap-2"><span className="text-red-600">刪除這個範本與所有項目？</span><button type="button" onClick={onDelete} className="rounded bg-red-600 px-2 py-1 text-white">確定刪除</button><button type="button" onClick={() => setSure(false)} className="rounded border px-2 py-1">取消</button></span>
  ) : (
    <button type="button" onClick={() => setSure(true)} className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">刪除範本</button>
  );
}

/** 失去焦點才儲存（內容有變才送出） */
function Cell({ value, label, onSave, list, number }: { value: string; label: string; onSave: (v: string) => unknown; list?: string; number?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  return (
    <td className="pr-1 py-1">
      <input aria-label={label} list={list} inputMode={number ? "decimal" : undefined} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} className={`${inp} ${number ? "w-20" : "min-w-32"}`} />
    </td>
  );
}
