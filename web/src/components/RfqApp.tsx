"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Opt = { id: string; name: string };
type Summary = { createdAt: string; thumbId: string | null; imageCount: number; id: string; code: string | null; industry: string; customer: string; dept: string; evaluator: string; sales: string; startDate: string; target: string; annualVolume: number | null; quotePrice: number | null; cost: number | null; margin: number | null; title: string; status: string; dueDate: string; projectName: string | null; mechProjectName: string | null; quoteCount: number; best: { vendor: string; total: number } | null; awardedVendor: string | null };
type Criterion = { id: string; name: string; weight: number; type: string };
type Quote = { id: string; vendor: string; price: number | null; currency: string; leadDays: number | null; note: string; scores: string };
type Detail = {
  images: { id: string; filename: string }[];
  id: string; code: string | null; industry: string; customer: string; dept: string; evaluator: string; sales: string; startDate: string; target: string; annualVolume: number | null; quotePrice: number | null; cost: number | null; margin: number | null; title: string; description: string; status: string; dueDate: string; awardedQuoteId: string | null;
  projectId: string | null; mechProjectId: string | null; projectName: string | null; mechProjectName: string | null; canDelete: boolean;
  criteria: Criterion[]; quotes: Quote[]; results: { id: string; per: Record<string, number>; total: number; rank: number }[];
};

const STATUS: Record<string, string> = { open: "詢價中", awarded: "已決標", closed: "已結案" };
const TYPE: Record<string, string> = { price: "價格（越低越好）", lead: "交期（越短越好）", manual: "人工評分 0–10" };
const inp = "rounded border bg-white px-2 py-1 text-sm";

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "操作失敗");
  return json;
}
const COLS: [string, string][] = [["code", "RFQ編號"], ["industry", "產業"], ["customer", "客戶"], ["title", "專案"], ["dept", "部門"], ["evaluator", "評估人員"], ["sales", "業務"], ["startDate", "開始日"], ["target", "目標"], ["annualVolume", "年用量"], ["quotePrice", "報價(USD)"], ["cost", "成本(USD)"], ["margin", "毛利率"], ["status", "狀態"], ["quoteCount", "供應商報價"], ["awardedVendor", "得標"]];
/** RFQ 所屬年度：有開始日用開始日的年，沒有就用建立日的年 */
const yearOf = (r: Summary) => (r.startDate || r.createdAt).slice(0, 4);

type Dim = "member" | "customer" | "industry";
const DIMS: [Dim, string][] = [["member", "成員"], ["customer", "客戶"], ["industry", "產業"]];
type Stat = { name: string; asEvaluator: number; asSales: number; total: number; open: number; awarded: number; closed: number; quoteSum: number; margins: number[] };
/** 成員統計：每個人以「評估人員」或「業務」出現的 RFQ（同一張不重複算）；範圍是起迄年度（含），空白代表不限 */
function memberStats(rows: Summary[], from: string, to: string, dim: Dim = "member") {
  const inRange = rows.filter((r) => (!from || yearOf(r) >= from) && (!to || yearOf(r) <= to));
  const map = new Map<string, Stat & { ids: Set<string> }>();
  const get = (name: string) => map.get(name) ?? map.set(name, { name, asEvaluator: 0, asSales: 0, total: 0, open: 0, awarded: 0, closed: 0, quoteSum: 0, margins: [], ids: new Set() }).get(name)!;
  for (const r of inRange) {
    const pairs = dim === "member" ? ([[r.evaluator, "e"], [r.sales, "s"]] as const) : ([[(dim === "customer" ? r.customer : r.industry) || "（未填）", "e"]] as const);
    for (const [name, role] of pairs) {
      if (!name) continue;
      const st = get(name);
      if (role === "e") st.asEvaluator++; else st.asSales++;
      if (st.ids.has(r.id)) continue; // 同一人又評估又當業務：狀態與金額只算一次
      st.ids.add(r.id);
      st.total++;
      if (r.status === "awarded") st.awarded++; else if (r.status === "closed") st.closed++; else st.open++;
      st.quoteSum += r.quotePrice ?? 0;
      if (r.margin != null) st.margins.push(r.margin);
    }
  }
  const stats = [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "zh-Hant"));
  return { stats, rfqCount: inRange.length, unassigned: dim === "member" ? inRange.filter((r) => !r.evaluator && !r.sales).length : 0 };
}

/** 關鍵字搜尋：空白分隔多個關鍵字，每個都要出現在這筆 RFQ 的任何文字欄位（編號、產業、客戶、專案、部門、人員、目標、所屬專案、得標廠商、最高分廠商…），不分大小寫 */
function matchRows(rows: Summary[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => {
    const hay = [r.code, r.industry, r.customer, r.title, r.dept, r.evaluator, r.sales, r.startDate, r.target, r.annualVolume, r.quotePrice, r.cost, r.projectName, r.mechProjectName, r.awardedVendor, r.best?.vendor, STATUS[r.status]].filter((v) => v != null && v !== "").join("\n").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
/** 排序：空值一律排最後；數字比大小，文字用中文排序 */
function sortRows(rows: Summary[], sort: { key: string; dir: "asc" | "desc" } | null) {
  if (!sort) return rows;
  const val = (r: Summary) => (r as unknown as Record<string, string | number | null>)[sort.key];
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const ex = x == null || x === "", ey = y == null || y === "";
    if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "zh-Hant");
    return sort.dir === "asc" ? c : -c;
  });
}
async function uploadImage(rfqId: string, file: File) {
  const fd = new FormData();
  fd.append("file", file, file.name || "貼上的圖片.png");
  const res = await fetch(`/api/rfq/${rfqId}/images`, { method: "POST", body: fd });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "圖片上傳失敗");
}

/** 貼上圖片區：點一下讓它取得焦點後按 Ctrl+V 貼上（截圖、複製的圖片都行），也可拖放或選檔 */
function PasteZone({ onFiles, label }: { onFiles: (files: File[]) => void; label: string }) {
  const take = (list: File[]) => {
    const files = list.filter((f) => f.type.startsWith("image/"));
    if (files.length) onFiles(files);
  };
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={label}
      onPaste={(e) => {
        const files = Array.from(e.clipboardData.items).flatMap((i) => (i.kind === "file" && i.type.startsWith("image/") ? [i.getAsFile()] : [])).filter((f): f is File => !!f);
        if (files.length) { e.preventDefault(); take(files); }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); take(Array.from(e.dataTransfer.files)); }}
      className="flex flex-wrap items-center gap-2 rounded border-2 border-dashed bg-slate-50 px-3 py-4 text-sm text-slate-500 focus:border-blue-500 focus:outline-none"
    >
      <span>🖼️ 點這裡後按 <kbd className="rounded border bg-white px-1">Ctrl</kbd>+<kbd className="rounded border bg-white px-1">V</kbd> 貼上圖片，或拖放到這裡</span>
      <label className="cursor-pointer rounded border bg-white px-2 py-1 text-slate-700 hover:bg-slate-100">
        選擇圖片檔
        <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple className="sr-only" aria-label={`${label}（選檔）`} onChange={(e) => { take(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </label>
    </div>
  );
}

const num = (v: string) => (v.trim() === "" ? null : Number(v));

/** RFQ 評估：詢價單列表＋單張的供應商報價比較、加權評分與排名。「我的專案」與「機構件」兩個入口共用，kind 決定預設篩選。 */
export default function RfqApp({ initialKind, projects, mechProjects, people }: { initialKind: "" | "mech"; projects: Opt[]; mechProjects: Opt[]; people: { name: string; job: string }[] }) {
  const [kind, setKind] = useState<string>(initialKind);
  const [list, setList] = useState<Summary[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [yFrom, setYFrom] = useState("");
  const [yTo, setYTo] = useState("");
  const [dim, setDim] = useState<Dim>("member");
  const [listOpen, setListOpen] = useState(false);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [armDel, setArmDel] = useState(false);
  const [pickAward, setPickAward] = useState(false); // 選了「已決標」但還沒選得標者（得標者選好才會存檔）
  const blank = { code: "", title: "", industry: "", customer: "", dept: "", evaluator: "", sales: "", startDate: "", target: "", annualVolume: "", quotePrice: "", cost: "", link: "", due: "" };
  const [nr, setNr] = useState(blank);
  const [pending, setPending] = useState<{ file: File; url: string }[]>([]);
  const [imp, setImp] = useState<{ csv: string; res: { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean } | null }>({ csv: "", res: null });
  const [nc, setNc] = useState({ name: "", weight: "10" });
  const [nq, setNq] = useState({ vendor: "", price: "", leadDays: "" });

  const loadList = useCallback(async () => setList(await call("GET", `/api/rfq${kind ? `?kind=${kind}` : ""}`)), [kind]);
  const loadDetail = useCallback(async (id: string) => setD(await call("GET", `/api/rfq/${id}`)), []);
  useEffect(() => {
    loadList().catch((e) => setError(e.message));
  }, [loadList]);
  useEffect(() => {
    if (!openId) return setD(null);
    loadDetail(openId).catch((e) => setError(e.message));
  }, [openId, loadDetail]);

  const run = async (fn: () => Promise<unknown>, after?: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      if (openId) await loadDetail(openId);
      await (after ?? loadList)();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗");
    }
  };

  const create = () =>
    run(async () => {
      const [t, id] = nr.link.split(":");
      const r = await call("POST", "/api/rfq", {
        code: nr.code, title: nr.title, industry: nr.industry, customer: nr.customer, dept: nr.dept, evaluator: nr.evaluator, sales: nr.sales, startDate: nr.startDate, target: nr.target,
        annualVolume: num(nr.annualVolume), quotePrice: num(nr.quotePrice), cost: num(nr.cost), dueDate: nr.due,
        ...(t === "p" ? { projectId: id } : t === "m" ? { mechProjectId: id } : {}),
      });
      setNr(blank);
      const files = pending;
      setPending([]);
      for (const p of files) {
        URL.revokeObjectURL(p.url);
        await uploadImage(r.id, p.file).catch((e) => setError(e.message));
      }
      setOpenId(r.id);
    });

  const shown = matchRows(list ?? [], q);
  const years = [...new Set((list ?? []).map(yearOf))].sort();
  const { stats, rfqCount, unassigned } = memberStats(list ?? [], yFrom, yTo, dim);
  const dimLabel = DIMS.find(([k]) => k === dim)![1];
  const fileRef = useRef<HTMLInputElement>(null);
  const previewFile = async (csv: string) => {
    setError("");
    try {
      setImp({ csv, res: await call("POST", "/api/rfq/import", { csv, dryRun: true }) });
    } catch (e) {
      setImp({ csv: "", res: null });
      setError(e instanceof Error ? e.message : "匯入失敗");
    }
  };
  const runImport = async (dryRun: boolean) => {
    setError("");
    try {
      const res = await call("POST", "/api/rfq/import", { csv: imp.csv, dryRun });
      setImp({ csv: dryRun ? imp.csv : "", res });
      if (!dryRun) await loadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "匯入失敗");
    }
  };
  const patchRfq = (b: object) => run(() => call("PATCH", `/api/rfq/${openId}`, b));
  const scoreOf = (q: Quote, c: Criterion) => (JSON.parse(q.scores || "{}") as Record<string, number>)[c.id];

  return (
    <div className="space-y-4">
      {/* 評估人員、業務：從使用者清單選，也可打關鍵字快選；以前輸入過的名字也會列出 */}
      <datalist id="rfq-people">{people.map((p) => <option key={p.name} value={p.name} label={p.job || undefined} />)}</datalist>
      <h1 className="text-xl font-bold">🧾 RFQ評估 <span className="text-xs font-normal text-slate-500">多家供應商報價比較與評分</span></h1>
      {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section aria-label="新增 RFQ" className="space-y-2 rounded-lg border bg-white p-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <F label="RFQ編號（空白自動編）"><input aria-label="新 RFQ 編號" value={nr.code} onChange={(e) => setNr({ ...nr, code: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="專案"><input aria-label="新 RFQ 專案" value={nr.title} onChange={(e) => setNr({ ...nr, title: e.target.value })} className={`${inp} w-full`} placeholder="例如：電動車充電槍外殼" /></F>
          <F label="產業"><input aria-label="新 RFQ 產業" value={nr.industry} onChange={(e) => setNr({ ...nr, industry: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="客戶"><input aria-label="新 RFQ 客戶" value={nr.customer} onChange={(e) => setNr({ ...nr, customer: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="部門"><input aria-label="新 RFQ 部門" value={nr.dept} onChange={(e) => setNr({ ...nr, dept: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="評估人員"><input aria-label="新 RFQ 評估人員" list="rfq-people" autoComplete="off" placeholder="選擇或輸入關鍵字" value={nr.evaluator} onChange={(e) => setNr({ ...nr, evaluator: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="業務"><input aria-label="新 RFQ 業務" list="rfq-people" autoComplete="off" placeholder="選擇或輸入關鍵字" value={nr.sales} onChange={(e) => setNr({ ...nr, sales: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="開始日"><input aria-label="新 RFQ 開始日" type="date" value={nr.startDate} onChange={(e) => setNr({ ...nr, startDate: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="目標"><input aria-label="新 RFQ 目標" value={nr.target} onChange={(e) => setNr({ ...nr, target: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="年用量"><input aria-label="新 RFQ 年用量" type="number" min={0} value={nr.annualVolume} onChange={(e) => setNr({ ...nr, annualVolume: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="報價（USD）"><input aria-label="新 RFQ 報價" type="number" min={0} step="any" value={nr.quotePrice} onChange={(e) => setNr({ ...nr, quotePrice: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="成本（USD）"><input aria-label="新 RFQ 成本" type="number" min={0} step="any" value={nr.cost} onChange={(e) => setNr({ ...nr, cost: e.target.value })} className={`${inp} w-full`} /></F>
          <F label="掛在專案">
            <select aria-label="新 RFQ 掛載專案" value={nr.link} onChange={(e) => setNr({ ...nr, link: e.target.value })} className={`${inp} w-full`}>
              <option value="">（不掛專案）</option>
              <optgroup label="我的專案">{projects.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup>
              <optgroup label="機構件">{mechProjects.map((p) => <option key={p.id} value={`m:${p.id}`}>{p.name}</option>)}</optgroup>
            </select>
          </F>
          <F label="供應商報價截止日"><input aria-label="新 RFQ 截止日" type="date" value={nr.due} onChange={(e) => setNr({ ...nr, due: e.target.value })} className={`${inp} w-full`} /></F>
        </div>
        <PasteZone label="新 RFQ 貼上圖片" onFiles={(fs) => setPending((cur) => [...cur, ...fs.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 8))} />
        {pending.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="待上傳圖片">
            {pending.map((p, i) => (
              <li key={p.url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`待上傳圖片 ${i + 1}`} className="h-20 w-20 rounded border object-cover" />
                <button aria-label={`移除待上傳圖片 ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPending((cur) => cur.filter((x) => x !== p)); }} className="absolute -right-1 -top-1 rounded-full bg-slate-700 px-1 text-xs text-white">✕</button>
              </li>
            ))}
          </ul>
        )}
        <button onClick={create} disabled={!nr.title.trim()} className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:opacity-40">＋ 新增 RFQ</button>
      </section>


      <div className="flex items-center gap-2 text-sm">
        <span>顯示</span>
        <select aria-label="RFQ 範圍" value={kind} onChange={(e) => { setKind(e.target.value); setOpenId(null); }} className={inp}>
          <option value="">全部</option><option value="project">我的專案</option><option value="mech">機構件</option>
        </select>
        <a href={`/api/rfq/export${kind ? `?kind=${kind}` : ""}`} className="rounded border bg-white px-2 py-1 hover:bg-slate-50">⬇️ 匯出清單 CSV</a>
        <button type="button" onClick={() => fileRef.current?.click()} className="rounded border bg-white px-2 py-1 hover:bg-slate-50">⬆️ 匯入 CSV</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" aria-label="RFQ CSV 檔案" className="sr-only" tabIndex={-1}
          onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) await previewFile(await f.text()); }} />
        <input type="search" aria-label="搜尋 RFQ" placeholder="🔍 關鍵字搜尋 RFQ（空白分隔多個）" value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value.trim()) setListOpen(true); }} className={`${inp} w-72`} />
      </div>
      {imp.res && (
        <section aria-label="匯入 CSV" data-testid="rfq-import" className="space-y-2 rounded-lg border bg-white p-3 text-sm">
          <div role="status" data-testid="rfq-import-result">
            {imp.res.dryRun ? "預覽：" : "已匯入："}新增 {imp.res.created} 筆、更新 {imp.res.updated} 筆{imp.res.errors.length > 0 && `、略過 ${imp.res.errors.length} 列有問題`}
            {imp.res.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-600">{imp.res.errors.map((er) => <li key={er.row}>第 {er.row} 列：{er.message}</li>)}</ul>}
          </div>
          <p className="text-xs text-slate-500">欄位同「匯出清單 CSV」。RFQ編號和現有的相同就更新（空白儲存格不動原值），否則新增（編號空白自動編，新增要有「專案」）。</p>
          <div className="flex gap-2">
            {imp.res.dryRun && <button onClick={() => runImport(false)} disabled={imp.res.created + imp.res.updated === 0} className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:opacity-40">確認匯入</button>}
            <button onClick={() => setImp({ csv: "", res: null })} className="rounded border bg-white px-3 py-1.5 hover:bg-slate-50">{imp.res.dryRun ? "取消" : "關閉"}</button>
          </div>
        </section>
      )}


      <details className="rounded-lg border bg-white text-sm" data-testid="rfq-stats">
        <summary className="cursor-pointer select-none px-3 py-2 font-semibold">📊 統計 <span className="font-normal text-slate-500">（依成員、客戶、產業；可設定年度範圍）</span></summary>
        <div className="space-y-2 border-t p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span>統計依</span>
            <select aria-label="統計維度" value={dim} onChange={(e) => setDim(e.target.value as Dim)} className={inp}>{DIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <span>統計年度</span>
            <select aria-label="統計起年" value={yFrom} onChange={(e) => setYFrom(e.target.value)} className={inp}><option value="">不限</option>{years.map((y) => <option key={y} value={y}>{y} 年</option>)}</select>
            <span>～</span>
            <select aria-label="統計迄年" value={yTo} onChange={(e) => setYTo(e.target.value)} className={inp}><option value="">不限</option>{years.map((y) => <option key={y} value={y}>{y} 年</option>)}</select>
            <span className="text-xs text-slate-500" data-testid="rfq-stats-summary">範圍內共 {rfqCount} 張 RFQ{unassigned > 0 && `（${unassigned} 張沒有填評估人員與業務）`}；年度以開始日為準，沒填開始日用建立日</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full" aria-label={`${dimLabel}統計`}>
              <thead><tr className="whitespace-nowrap text-left text-xs text-slate-500">
                {[dimLabel, ...(dim === "member" ? ["評估件數", "業務件數"] : []), "RFQ 合計", "詢價中", "已決標", "已結案", "報價合計(USD)", "平均毛利率"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {stats.map((m) => (
                  <tr key={m.name} className="border-t" data-member={m.name}>
                    <td className="px-3 py-1.5 font-medium">{m.name}</td>
                    {dim === "member" && <td className="px-3 text-right" data-col="evaluator">{m.asEvaluator}</td>}
                    {dim === "member" && <td className="px-3 text-right" data-col="sales">{m.asSales}</td>}
                    <td className="px-3 text-right font-semibold" data-col="total">{m.total}</td>
                    <td className="px-3 text-right">{m.open}</td>
                    <td className="px-3 text-right">{m.awarded}</td>
                    <td className="px-3 text-right">{m.closed}</td>
                    <td className="px-3 text-right" data-col="quote">{Math.round(m.quoteSum * 100) / 100}</td>
                    <td className="px-3 text-right" data-col="margin">{m.margins.length ? `${Math.round((m.margins.reduce((a, b) => a + b, 0) / m.margins.length) * 10) / 10}%` : "—"}</td>
                  </tr>
                ))}
                {stats.length === 0 && <tr><td colSpan={9} className="px-3 py-4 text-center text-slate-400">這個年度範圍沒有可統計的 RFQ</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </details>

      <details className="rounded-lg border bg-white" data-testid="rfq-list" open={listOpen} onToggle={(e) => setListOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer select-none px-3 py-2 font-semibold">📋 RFQ清單 <span className="font-normal text-slate-500">（{q.trim() ? `符合 ${shown.length} / ${list?.length ?? 0}` : `${list?.length ?? 0}`} 筆，點標題可排序）</span></summary>
        <div className="overflow-x-auto border-t">
        <table className="w-full text-sm" aria-label="RFQ 列表">
          <thead><tr className="whitespace-nowrap text-left text-xs text-slate-500">
            <th className="px-3 py-2">圖片</th>
            {COLS.map(([k, h]) => (
              <th key={k} className="px-3 py-2" aria-sort={sort?.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                <button type="button" onClick={() => setSort(sort?.key === k ? { key: k, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: k, dir: "asc" })} title="點一下由小到大，再點一下由大到小" className="whitespace-nowrap hover:text-slate-900">
                  {h}{sort?.key === k && (sort.dir === "asc" ? " ▲" : " ▼")}
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>
            {sortRows(shown, sort).map((r) => (
              <tr key={r.id} className={`border-t ${openId === r.id ? "bg-slate-50" : ""}`} data-code={r.code ?? ""}>
                <td className="px-3 py-1" data-col="thumb">
                  {r.thumbId ? (
                    <button type="button" onClick={() => { setOpenId(r.id); setArmDel(false); setPickAward(false); }} aria-label={`${r.title} 的圖片（共 ${r.imageCount} 張）`} className="relative block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/rfq/${r.id}/images/${r.thumbId}`} alt="" loading="lazy" className="h-10 w-10 rounded border object-cover" />
                      {r.imageCount > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-slate-700 px-1 text-[10px] text-white">{r.imageCount}</span>}
                    </button>
                  ) : <span className="text-slate-300">—</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{r.code ?? "—"}</td>
                <td className="px-3">{r.industry}</td>
                <td className="px-3">{r.customer}</td>
                <td className="px-3"><button onClick={() => { setOpenId(openId === r.id ? null : r.id); setArmDel(false); setPickAward(false); }} className="text-left text-blue-700 hover:underline">{r.title}</button>
                  {(r.mechProjectName || r.projectName) && <div className="text-xs text-slate-400">{r.mechProjectName ? `機構件：${r.mechProjectName}` : r.projectName}</div>}</td>
                <td className="px-3">{r.dept}</td>
                <td className="px-3">{r.evaluator}</td>
                <td className="px-3">{r.sales}</td>
                <td className="whitespace-nowrap px-3">{r.startDate}</td>
                <td className="px-3">{r.target}</td>
                <td className="px-3 text-right">{r.annualVolume ?? ""}</td>
                <td className="px-3 text-right">{r.quotePrice ?? ""}</td>
                <td className="px-3 text-right">{r.cost ?? ""}</td>
                <td className="px-3 text-right" data-col="margin">{r.margin != null ? `${r.margin}%` : "—"}</td>
                <td className="whitespace-nowrap px-3">{STATUS[r.status] ?? r.status}</td>
                <td className="px-3">{r.quoteCount > 0 ? `${r.quoteCount} 家${r.best ? `，最高 ${r.best.vendor}（${r.best.total}）` : ""}` : "—"}</td>
                <td className="px-3">{r.awardedVendor ?? "—"}</td>
              </tr>
            ))}
            {list && shown.length === 0 && <tr><td colSpan={17} className="px-3 py-6 text-center text-slate-400">{list.length === 0 ? "還沒有 RFQ" : "沒有符合關鍵字的 RFQ"}</td></tr>}
          </tbody>
        </table>
        </div>
      </details>

      {d && (
        <section aria-label="RFQ 內容" className="space-y-4 rounded-lg border bg-white p-3" key={d.id}>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="RFQ 專案名稱" defaultValue={d.title} onBlur={(e) => e.target.value.trim() && e.target.value !== d.title && patchRfq({ title: e.target.value })} className={`${inp} w-64 font-semibold`} />
            <select aria-label="RFQ 狀態" value={pickAward ? "awarded" : d.status} onChange={(e) => (e.target.value === "awarded" ? setPickAward(true) : (setPickAward(false), patchRfq({ status: e.target.value })))} className={inp}>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {(d.status === "awarded" || pickAward) && (
              <select aria-label="得標供應商" value={d.awardedQuoteId ?? ""} onChange={(e) => e.target.value && (setPickAward(false), patchRfq({ status: "awarded", awardedQuoteId: e.target.value }))} className={inp}>
                <option value="">選擇得標供應商</option>
                {d.quotes.map((q) => <option key={q.id} value={q.id}>{q.vendor}</option>)}
              </select>
            )}
            <input aria-label="報價截止日" type="date" defaultValue={d.dueDate} onBlur={(e) => e.target.value !== d.dueDate && patchRfq({ dueDate: e.target.value })} className={inp} />
            <a href={`/api/rfq/${d.id}/export`} className="rounded border bg-white px-2 py-1 text-sm hover:bg-slate-50">⬇️ 匯出 CSV</a>
            {d.canDelete && (
              <button onClick={() => (armDel ? (async () => { setError(""); try { await call("DELETE", `/api/rfq/${d.id}`); setOpenId(null); setArmDel(false); await loadList(); } catch (e) { setError(e instanceof Error ? e.message : "操作失敗"); } })() : setArmDel(true))} className={`rounded border px-2 py-1 text-sm ${armDel ? "border-red-600 bg-red-600 text-white" : "text-red-600 hover:bg-red-50"}`}>
                {armDel ? "再按一次確認刪除" : "刪除"}
              </button>
            )}
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {([["code", "RFQ編號"], ["industry", "產業"], ["customer", "客戶"], ["dept", "部門"], ["evaluator", "評估人員"], ["sales", "業務"], ["target", "目標"]] as const).map(([k, label]) => (
              <F key={k} label={label}><input aria-label={`RFQ ${label}`} {...(k === "evaluator" || k === "sales" ? { list: "rfq-people", autoComplete: "off" } : {})} defaultValue={d[k] ?? ""} onBlur={(e) => e.target.value !== (d[k] ?? "") && patchRfq({ [k]: e.target.value })} className={`${inp} w-full`} /></F>
            ))}
            <F label="開始日"><input aria-label="RFQ 開始日" type="date" defaultValue={d.startDate} onBlur={(e) => e.target.value !== d.startDate && patchRfq({ startDate: e.target.value })} className={`${inp} w-full`} /></F>
            {([["annualVolume", "年用量"], ["quotePrice", "報價（USD）"], ["cost", "成本（USD）"]] as const).map(([k, label]) => (
              <F key={k} label={label}><input aria-label={`RFQ ${label}`} type="number" min={0} step="any" defaultValue={d[k] ?? ""} onBlur={(e) => num(e.target.value) !== d[k] && patchRfq({ [k]: num(e.target.value) })} className={`${inp} w-full`} /></F>
            ))}
            <F label="毛利率（報價 − 成本）÷ 報價"><div aria-label="RFQ 毛利率" className="px-2 py-1 font-semibold">{d.margin != null ? `${d.margin}%` : "—"}</div></F>
          </div>
          <div className="space-y-2">
            <h2 className="font-semibold">圖片 <span className="text-xs font-normal text-slate-500">（最多 8 張，第一張會當作清單縮圖）</span></h2>
            {d.images.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="RFQ 圖片">
                {d.images.map((im) => (
                  <li key={im.id} className="relative">
                    <a href={`/api/rfq/${d.id}/images/${im.id}`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/rfq/${d.id}/images/${im.id}`} alt={im.filename} className="h-28 w-28 rounded border object-cover" />
                    </a>
                    <button aria-label={`刪除圖片 ${im.filename}`} onClick={() => run(() => call("DELETE", `/api/rfq/${d.id}/images/${im.id}`))} className="absolute -right-1 -top-1 rounded-full bg-slate-700 px-1 text-xs text-white">✕</button>
                  </li>
                ))}
              </ul>
            )}
            <PasteZone label="RFQ 貼上圖片" onFiles={(fs) => run(async () => { for (const f of fs) await uploadImage(d.id, f); })} />
          </div>
          <textarea aria-label="RFQ 說明" defaultValue={d.description} onBlur={(e) => e.target.value !== d.description && patchRfq({ description: e.target.value })} placeholder="需求說明、規格、數量…（離開欄位自動儲存）" rows={2} className={`${inp} w-full`} />

          <div>
            <h2 className="mb-1 font-semibold">評分項目與權重</h2>
            <ul className="flex flex-wrap gap-2 text-sm" aria-label="評分項目">
              {d.criteria.map((c) => (
                <li key={c.id} className="flex items-center gap-1 rounded border bg-slate-50 px-2 py-1" title={TYPE[c.type]}>
                  <input aria-label={`${c.name} 名稱`} defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && run(() => call("PATCH", `/api/rfq/${d.id}/criteria/${c.id}`, { name: e.target.value }))} className={`${inp} w-24`} />
                  <span className="text-xs text-slate-500">權重</span>
                  <input aria-label={`${c.name} 權重`} type="number" min={0} defaultValue={c.weight} onBlur={(e) => Number(e.target.value) !== c.weight && run(() => call("PATCH", `/api/rfq/${d.id}/criteria/${c.id}`, { weight: Number(e.target.value) }))} className={`${inp} w-16`} />
                  <button aria-label={`刪除評分項目 ${c.name}`} onClick={() => run(() => call("DELETE", `/api/rfq/${d.id}/criteria/${c.id}`))} className="px-1 text-slate-400 hover:text-red-600">✕</button>
                </li>
              ))}
              <li className="flex items-center gap-1">
                <input aria-label="新評分項目名稱" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder="新增人工評分項目" className={`${inp} w-36`} />
                <input aria-label="新評分項目權重" type="number" min={0} value={nc.weight} onChange={(e) => setNc({ ...nc, weight: e.target.value })} className={`${inp} w-16`} />
                <button disabled={!nc.name.trim()} onClick={() => run(async () => { await call("POST", `/api/rfq/${d.id}/criteria`, { name: nc.name, weight: Number(nc.weight) || 0, type: "manual" }); setNc({ name: "", weight: "10" }); })} className="rounded border bg-white px-2 py-1 hover:bg-slate-50 disabled:opacity-40">＋</button>
              </li>
            </ul>
            <p className="mt-1 text-xs text-slate-500">價格＝最低價 ÷ 該家報價 × 10；交期＝最短交期 ÷ 該家交期 × 10；人工項目直接填 0–10。總分 = 加權平均 × 10（滿分 100）。</p>
          </div>

          <div className="overflow-x-auto">
            <h2 className="mb-1 font-semibold">供應商報價與評分</h2>
            <table className="w-full text-sm" aria-label="供應商報價">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="px-2 py-1">名次</th><th className="px-2">供應商</th><th className="px-2">報價</th><th className="px-2">幣別</th><th className="px-2">交期（天）</th>
                  {d.criteria.filter((c) => c.type === "manual").map((c) => <th key={c.id} className="px-2">{c.name}（0–10）</th>)}
                  <th className="px-2">各項得分</th><th className="px-2">總分</th><th className="px-2">備註</th><th />
                </tr>
              </thead>
              <tbody>
                {d.quotes.map((q) => {
                  const r = d.results.find((x) => x.id === q.id)!;
                  const win = d.awardedQuoteId === q.id;
                  return (
                    <tr key={q.id} className={`border-t align-top ${win ? "bg-green-50" : ""}`} data-vendor={q.vendor}>
                      <td className="px-2 py-1 font-semibold" data-col="rank">{r.rank}{win && " 🏆"}</td>
                      <td className="px-2 py-1"><input aria-label={`${q.vendor} 供應商`} defaultValue={q.vendor} onBlur={(e) => e.target.value.trim() && e.target.value !== q.vendor && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { vendor: e.target.value }))} className={`${inp} w-32`} /></td>
                      <td className="px-2 py-1"><input aria-label={`${q.vendor} 報價`} type="number" min={0} defaultValue={q.price ?? ""} onBlur={(e) => num(e.target.value) !== q.price && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { price: num(e.target.value) }))} className={`${inp} w-28`} /></td>
                      <td className="px-2 py-1"><input aria-label={`${q.vendor} 幣別`} defaultValue={q.currency} onBlur={(e) => e.target.value.trim() && e.target.value !== q.currency && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { currency: e.target.value }))} className={`${inp} w-16`} /></td>
                      <td className="px-2 py-1"><input aria-label={`${q.vendor} 交期`} type="number" min={0} defaultValue={q.leadDays ?? ""} onBlur={(e) => num(e.target.value) !== q.leadDays && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { leadDays: num(e.target.value) }))} className={`${inp} w-20`} /></td>
                      {d.criteria.filter((c) => c.type === "manual").map((c) => (
                        <td key={c.id} className="px-2 py-1"><input aria-label={`${q.vendor} ${c.name}`} type="number" min={0} max={10} step="0.5" defaultValue={scoreOf(q, c) ?? ""} onBlur={(e) => e.target.value !== "" && Number(e.target.value) !== scoreOf(q, c) && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { scores: { [c.id]: Number(e.target.value) } }))} className={`${inp} w-16`} /></td>
                      ))}
                      <td className="px-2 py-1 text-xs text-slate-500">{d.criteria.map((c) => `${c.name} ${r.per[c.id]}`).join("　")}</td>
                      <td className="px-2 py-1 font-semibold" data-col="total">{r.total}</td>
                      <td className="px-2 py-1"><input aria-label={`${q.vendor} 備註`} defaultValue={q.note} onBlur={(e) => e.target.value !== q.note && run(() => call("PATCH", `/api/rfq/${d.id}/quotes/${q.id}`, { note: e.target.value }))} className={`${inp} w-40`} /></td>
                      <td className="px-2 py-1"><button aria-label={`刪除報價 ${q.vendor}`} onClick={() => run(() => call("DELETE", `/api/rfq/${d.id}/quotes/${q.id}`))} className="px-1 text-slate-400 hover:text-red-600">✕</button></td>
                    </tr>
                  );
                })}
                {d.quotes.length === 0 && <tr><td colSpan={10} className="px-2 py-4 text-center text-slate-400">還沒有供應商報價，從下面新增</td></tr>}
              </tbody>
            </table>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <input aria-label="新供應商名稱" value={nq.vendor} onChange={(e) => setNq({ ...nq, vendor: e.target.value })} placeholder="供應商名稱" className={`${inp} w-40`} />
              <input aria-label="新供應商報價" type="number" min={0} value={nq.price} onChange={(e) => setNq({ ...nq, price: e.target.value })} placeholder="報價" className={`${inp} w-28`} />
              <input aria-label="新供應商交期" type="number" min={0} value={nq.leadDays} onChange={(e) => setNq({ ...nq, leadDays: e.target.value })} placeholder="交期（天）" className={`${inp} w-28`} />
              <button disabled={!nq.vendor.trim()} onClick={() => run(async () => { await call("POST", `/api/rfq/${d.id}/quotes`, { vendor: nq.vendor, price: num(nq.price), leadDays: num(nq.leadDays) }); setNq({ vendor: "", price: "", leadDays: "" }); })} className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:opacity-40">＋ 新增供應商</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">{label}</span>{children}</label>;
}
