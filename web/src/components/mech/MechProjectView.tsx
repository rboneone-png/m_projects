"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import GateDialog, { type UnmetInfo } from "./GateDialog";
import LocalTime from "@/components/LocalTime";

type Stage = { idx: number; code: string; name: string; gate: string; goal: string; pass: string; signers: string[] };
type Check = { id: string; stage: number; grp: string; text: string; dept: string; req: boolean; done: boolean; ev: string };
type SignRec = { by: Record<string, string>; date: string; note: string };
type Project = { id: string; code: string; name: string; grade: string; stage: number; status: string; pm: string; owner: string; start: string; due: string; note: string };
type ChangeRow = { id: string; no: string; content: string; reason: string; days: number; cost: number; status: string };
type Log = { id: string; at: string; text: string; userName: string };

const LIGHT_LABEL = { red: "紅", yellow: "黃", green: "綠" } as const;
const LIGHT_CLASS = { red: "bg-red-100 text-red-700", yellow: "bg-amber-100 text-amber-800", green: "bg-green-100 text-green-800" } as const;
const field = "mt-0.5 w-full rounded border bg-white px-2 py-1.5 text-sm";

export default function MechProjectView({ stay, nav, admin = false, stages, people, sign, light, remain, project, checks: initChecks, changes, logs }: {
  admin?: boolean;
  stay?: number;
  nav?: { prev: { id: string; code: string } | null; next: { id: string; code: string } | null };
  stages: Stage[]; people: string[]; sign: Record<string, SignRec>; light: "red" | "yellow" | "green" | ""; remain: string; project: Project; checks: Check[]; changes: ChangeRow[]; logs: Log[];
}) {
  const router = useRouter();
  const [p, setP] = useState(project);
  const [checks, setChecks] = useState(initChecks);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [gate, setGate] = useState<{ target: number | "complete"; unmet: UnmetInfo } | null>(null);
  const [newText, setNewText] = useState("");
  const [armDelete, setArmDelete] = useState(false);
  const [logText, setLogText] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const stagesRef = useRef<HTMLElement>(null);
  const setAll = (open: boolean) => stagesRef.current?.querySelectorAll("details").forEach((d) => { d.open = open; });
  const addLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const { res, json } = await call(`/api/mech/projects/${p.id}/logs`, "POST", { text: logText });
    if (!res.ok) return setError(json.error ?? "新增失敗");
    setLogText("");
    router.refresh();
  };
  const duplicate = async () => {
    const { res, json } = await call(`/api/mech/projects/${p.id}/duplicate`, "POST");
    if (!res.ok) return setError(json.error ?? "複製失敗");
    router.push(`/mech/${json.id}`);
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setNotice("已複製專案連結"); } catch { setError("無法複製，請手動複製網址"); }
  };

  const call = async (url: string, method: string, body?: object) => {
    setError("");
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { res, json };
  };

  const savePatch = async (patch: Partial<Project>) => {
    const prev = p;
    setP({ ...p, ...patch });
    const { res, json } = await call(`/api/mech/projects/${p.id}`, "PATCH", patch);
    if (!res.ok) { setP(prev); setError(json.error ?? "儲存失敗"); return false; }
    router.refresh();
    return true;
  };
  // 人員選項＝管理裡的使用者；案子上原本的名字（例如舊資料、已刪除的使用者）也保留為選項，才不會被清掉
  const personOpts = (cur: string) => (
    <>
      <option value="">-</option>
      {[...people, ...(cur && !people.includes(cur) ? [cur] : [])].map((n) => <option key={n}>{n}</option>)}
    </>
  );
  const text = (k: keyof Project) => ({
    defaultValue: p[k] as string,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (e.target.value !== p[k]) savePatch({ [k]: e.target.value }); },
  });

  const toggle = async (c: Check, done: boolean) => {
    const prev = checks;
    setChecks(checks.map((x) => (x.id === c.id ? { ...x, done } : x)));
    const { res, json } = await call(`/api/mech/projects/${p.id}/checks/${c.id}`, "PATCH", { done });
    if (!res.ok) { setChecks(prev); setError(json.error ?? "儲存失敗"); return; }
    router.refresh();
  };
  const saveEv = async (c: Check, ev: string) => {
    if (ev.trim() === c.ev) return;
    setChecks(checks.map((x) => (x.id === c.id ? { ...x, ev: ev.trim() } : x)));
    const { res, json } = await call(`/api/mech/projects/${p.id}/checks/${c.id}`, "PATCH", { ev });
    if (!res.ok) setError(json.error ?? "儲存失敗");
  };
  const addCheck = async () => {
    if (!newText.trim()) return;
    const { res, json } = await call(`/api/mech/projects/${p.id}/checks`, "POST", { stage: p.stage, text: newText });
    if (!res.ok) return setError(json.error ?? "新增失敗");
    setChecks([...checks, { id: json.id, stage: p.stage, grp: "自訂", text: newText.trim(), dept: "", req: false, done: false, ev: "" }]);
    setNewText("");
    router.refresh();
  };
  const removeCheck = async (c: Check) => {
    const { res, json } = await call(`/api/mech/projects/${p.id}/checks/${c.id}`, "DELETE");
    if (!res.ok) return setError(json.error ?? "刪除失敗");
    setChecks(checks.filter((x) => x.id !== c.id));
  };

  const moveTo = async (target: number | "complete", force?: string) => {
    setBusy(true);
    try {
      const body = target === "complete" ? { complete: true } : { target };
      const { res, json } = await call(`/api/mech/projects/${p.id}/move`, "POST", { ...body, ...(force ? { force: true, reason: force } : {}) });
      if (res.status === 409 && json.unmet) return setGate({ target, unmet: json.unmet });
      if (!res.ok) return setError(json.error ?? "移動失敗");
      setGate(null);
      setP({ ...p, stage: json.stage, status: json.status });
      setNotice(target === "complete" ? (json.status === "已完成" ? "最後關卡已完成，專案結案" : "關卡已完成，進入下一關") : "已移動");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const saveSign = async (stage: number, rec: SignRec) => {
    const { res, json } = await call(`/api/mech/projects/${p.id}/sign`, "PUT", { stage, ...rec });
    if (!res.ok) return setError(json.error ?? "儲存失敗");
    router.refresh();
  };

  const remove = async () => {
    if (!armDelete) return setArmDelete(true);
    const { res, json } = await call(`/api/mech/projects/${p.id}`, "DELETE");
    if (!res.ok) return setError(json.error ?? "刪除失敗");
    router.push("/mech");
  };

  const syncTemplate = async () => {
    const { res, json } = await call(`/api/mech/projects/${p.id}/sync-template`, "POST");
    if (!res.ok) return setError(json.error ?? "同步失敗");
    setNotice(`已同步模板：新增 ${json.added} 項、移除 ${json.removed} 項`);
    router.refresh();
  };

  const stageName = (i: number) => { const s = stages.find((x) => x.idx === i); return s ? `${s.code} ${s.name}` : String(i); };

  return (
    <div className="space-y-4" data-testid="mech-project">
      <div className="rounded-lg border bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-slate-500">{p.code}</span>
          {stay !== undefined && p.status !== "已完成" && <span data-testid="stay-days" className="text-xs text-slate-500">停留本關卡 {stay} 天</span>}
          <span className="ml-auto flex flex-wrap items-center gap-1 text-xs print:hidden">
            {nav?.prev && <Link href={`/mech/${nav.prev.id}`} className="rounded border px-2 py-0.5 hover:bg-slate-50" title={nav.prev.code}>← 上一案</Link>}
            {nav?.next && <Link href={`/mech/${nav.next.id}`} className="rounded border px-2 py-0.5 hover:bg-slate-50" title={nav.next.code}>下一案 →</Link>}
            <button type="button" onClick={copyLink} className="rounded border px-2 py-0.5 hover:bg-slate-50">🔗 複製連結</button>
            <a href={`/api/mech/projects/${p.id}/export`} className="rounded border px-2 py-0.5 hover:bg-slate-50">⬇️ 檢核表 CSV</a>
            <button type="button" onClick={() => window.print()} className="rounded border px-2 py-0.5 hover:bg-slate-50">🖨️ 列印</button>
            <button type="button" onClick={duplicate} className="rounded border px-2 py-0.5 hover:bg-slate-50">📄 複製專案</button>
          </span>
          {light ? <span className={`rounded-full px-2 text-xs ${LIGHT_CLASS[light]}`}>{LIGHT_LABEL[light]} {remain}</span> : <span className="rounded-full border px-2 text-xs text-slate-500">{p.status === "已完成" ? "已完成" : "未設日期"}</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm sm:col-span-2">專案名稱<input aria-label="專案名稱" {...text("name")} maxLength={200} className={field} /></label>
          <label className="text-sm">等級<select aria-label="等級" value={p.grade} onChange={(e) => savePatch({ grade: e.target.value })} className={field}>{["A", "B", "C"].map((g) => <option key={g}>{g}</option>)}</select></label>
          <label className="text-sm">目前階段<select aria-label="目前階段" value={p.stage} onChange={(e) => moveTo(Number(e.target.value))} className={field}>{stages.map((s) => <option key={s.idx} value={s.idx}>{s.code} {s.name}</option>)}</select></label>
          <label className="text-sm">狀態<select aria-label="狀態" value={p.status} onChange={(e) => savePatch({ status: e.target.value })} className={field}>{["進行中", "等待外部", "暫停", ...(p.status === "已完成" ? ["已完成"] : [])].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="text-sm">PM<select aria-label="PM" value={p.pm} onChange={(e) => savePatch({ pm: e.target.value })} className={field}>{personOpts(p.pm)}</select></label>
          <label className="text-sm">負責人<select aria-label="負責人" value={p.owner} onChange={(e) => savePatch({ owner: e.target.value })} className={field}>{personOpts(p.owner)}</select></label>
          <label className="text-sm">起始日<input aria-label="起始日" type="date" {...text("start")} className={field} /></label>
          <label className="text-sm">預計完成日<input aria-label="預計完成日" type="date" {...text("due")} className={field} /></label>
        </div>
        <label className="mt-3 block text-sm">備註／進度說明<textarea aria-label="備註" {...text("note")} rows={2} maxLength={2000} className={field} /></label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {p.status !== "已完成" && <button type="button" disabled={busy} onClick={() => moveTo("complete")} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">✅ 完成本關卡</button>}
          {admin && <button type="button" disabled={busy} onClick={syncTemplate} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">🔄 同步最新模板</button>}
          {notice && <span role="status" className="text-sm text-green-700">✓ {notice}</span>}
          {error && <span role="alert" className="text-sm text-red-700">⚠️ {error}</span>}
        </div>
      </div>

      <section ref={stagesRef} className="space-y-2" aria-label="關卡確認">
        <h2 className="font-semibold">關卡確認 <span className="text-xs font-normal text-slate-500">（必要項目與簽核未完成不能放行到下一關；每項要有證據才能勾選）</span></h2>
        <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
          <label className="flex items-center gap-1"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> 只看未完成項目</label>
          <button type="button" onClick={() => setAll(true)} className="rounded border px-2 py-0.5 text-xs">全部展開</button>
          <button type="button" onClick={() => setAll(false)} className="rounded border px-2 py-0.5 text-xs">全部收合</button>
        </div>
        {stages.map((st) => {
          const all = checks.filter((c) => c.stage === st.idx);
          const items = onlyOpen ? all.filter((c) => !c.done) : all;
          if (!items.length && st.idx !== p.stage && !st.signers.length) return null;
          const grps = [...new Set(items.map((c) => c.grp))];
          const rec = sign[String(st.idx)] ?? { by: {}, date: "", note: "" };
          const missing = st.signers.filter((r) => !rec.by[r]?.trim());
          return (
            <details key={st.idx} data-testid={`stage-block-${st.idx}`} open={st.idx === p.stage} className={`rounded-lg border bg-white p-3 ${st.idx === p.stage ? "border-blue-500 bg-blue-50/40" : ""}`}>
              <summary className="cursor-pointer">
                <b>{st.code} {st.name}</b>{st.gate && <span className="ml-2 text-xs text-slate-500">關卡：{st.gate}</span>}
                <span className="ml-2 font-mono text-xs text-slate-500" data-testid="stage-progress">必要 {all.filter((c) => c.req && c.done).length}/{all.filter((c) => c.req).length} · 全部 {all.filter((c) => c.done).length}/{all.length}</span>
                {st.idx === p.stage && <span className="ml-2 rounded-full bg-green-100 px-2 text-xs text-green-800">目前階段</span>}
              </summary>
              {st.goal && <p className="mt-2 text-xs text-slate-500">{st.goal}</p>}
              {grps.map((g) => (
                <div key={g}>
                  {g && <div className="mt-3 text-xs font-bold text-slate-500">{g}</div>}
                  {items.filter((c) => c.grp === g).map((c) => (
                    <div key={c.id} className="border-b border-dashed py-1.5" data-testid="check-row">
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" aria-label={c.text} checked={c.done} onChange={(e) => toggle(c, e.target.checked)} className="mt-1" />
                        <span className="min-w-0 flex-1 break-words">{c.text}</span>
                        <span className={`rounded-full px-2 text-xs ${c.req ? "bg-blue-100 text-blue-800" : "border text-slate-500"}`}>{c.req ? "必要" : "建議"}</span>
                        {c.dept && <span className="text-xs text-slate-500">{c.dept}</span>}
                        {c.grp === "自訂" && <button type="button" aria-label="刪除自訂項目" onClick={() => removeCheck(c)} className="text-xs text-slate-400 hover:text-red-600">✕</button>}
                      </label>
                      <input aria-label={`證據：${c.text}`} defaultValue={c.ev} onBlur={(e) => saveEv(c, e.target.value)} maxLength={500} placeholder="證據（報告、記錄或簽核單編號）" className="mt-1 ml-6 w-[calc(100%-1.5rem)] rounded border px-2 py-1 text-xs" />
                    </div>
                  ))}
                </div>
              ))}
              {st.pass && <div className="mt-3 rounded bg-slate-100 px-2 py-1.5 text-sm"><b>{st.code} 通過條件：</b>{st.pass}</div>}
              {st.signers.length > 0 && <SignBox stage={st} rec={rec} missing={missing.length} onSave={(r) => saveSign(st.idx, r)} />}
              {st.idx === p.stage && (
                <div className="mt-3 flex gap-2">
                  <input aria-label="新增確認項目" value={newText} onChange={(e) => setNewText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCheck()} placeholder="新增本階段的確認項目（只加在這個案子）" className="flex-1 rounded border px-2 py-1.5 text-sm" />
                  <button type="button" onClick={addCheck} className="rounded border px-3 py-1.5 text-sm">新增</button>
                </div>
              )}
            </details>
          );
        })}
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="變更申請">
        <h2 className="mb-2 font-semibold">變更申請（{changes.length}）</h2>
        {changes.length ? (
          <table className="w-full text-sm" data-testid="project-changes">
            <tbody>
              {changes.map((c) => (
                <tr key={c.id} className="border-t"><td className="py-1 pr-2 font-mono">{c.no}</td><td>{c.content}<div className="text-xs text-slate-500">{c.reason}</div></td><td className="font-mono">{c.days} 天</td><td className="font-mono">{c.cost.toLocaleString()}</td><td>{c.status}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-sm text-slate-500">尚無變更</p>}
        <Link href={`/mech/changes?project=${p.id}`} className="mt-2 inline-block rounded border px-3 py-1 text-sm">＋ 新增變更申請</Link>
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="紀錄">
        <h2 className="mb-2 font-semibold">紀錄</h2>
        <form onSubmit={addLog} className="mb-2 flex gap-2 print:hidden">
          <input aria-label="新增紀錄" placeholder="新增一筆紀錄（會議結論、客戶來電…）" value={logText} maxLength={500} onChange={(e) => setLogText(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1.5 text-sm" />
          <button disabled={!logText.trim()} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">新增</button>
        </form>
        <ul className="space-y-1 text-sm text-slate-600" data-testid="mech-log">
          {logs.map((l) => <li key={l.id}><LocalTime iso={l.at} /> {l.text}{l.userName && <span className="text-xs text-slate-400"> · {l.userName}</span>}</li>)}
        </ul>
      </section>

      <div className="flex justify-end">
        <button type="button" onClick={remove} className={`rounded border px-3 py-1.5 text-sm ${armDelete ? "border-red-600 text-red-700" : ""}`}>{armDelete ? "再按一次確認刪除" : "刪除專案"}</button>
      </div>

      {gate && (
        <GateDialog
          busy={busy}
          intro={gate.target === "complete" ? `${p.code} ${p.name} 要完成「${stageName(p.stage)}」` : `${p.code} ${p.name} 要從「${stageName(p.stage)}」移到「${stageName(gate.target)}」`}
          unmet={gate.unmet}
          onCancel={() => setGate(null)}
          onForce={(reason) => moveTo(gate.target, reason)}
        />
      )}
    </div>
  );
}

function SignBox({ stage, rec, missing, onSave }: { stage: Stage; rec: SignRec; missing: number; onSave: (r: SignRec) => void }) {
  const [by, setBy] = useState<Record<string, string>>(rec.by);
  const [date, setDate] = useState(rec.date);
  const [note, setNote] = useState(rec.note);
  const save = (next: Partial<SignRec> = {}) => onSave({ by, date, note, ...next });
  return (
    <div className="mt-3 rounded border bg-slate-50 p-3" data-testid={`sign-${stage.idx}`}>
      <div className="mb-2 text-xs text-slate-500">{missing ? `關卡簽核：尚缺 ${missing} 個單位` : `關卡簽核：已完成${rec.date ? `，通過日期 ${rec.date.replace(/-/g, "/")}` : ""}`}</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {stage.signers.map((r) => (
          <label key={r} className="text-xs">{r}<input aria-label={`${stage.code} 簽核 ${r}`} value={by[r] ?? ""} onChange={(e) => setBy({ ...by, [r]: e.target.value })} onBlur={() => save()} placeholder="簽核人姓名" className="mt-0.5 w-full rounded border bg-white px-2 py-1 text-sm" /></label>
        ))}
        <label className="text-xs">通過日期<input aria-label={`${stage.code} 通過日期`} type="date" value={date} onChange={(e) => { setDate(e.target.value); save({ date: e.target.value }); }} className="mt-0.5 w-full rounded border bg-white px-2 py-1 text-sm" /></label>
      </div>
      <label className="mt-2 block text-xs">備註<input aria-label={`${stage.code} 簽核備註`} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => save()} className="mt-0.5 w-full rounded border bg-white px-2 py-1 text-sm" /></label>
    </div>
  );
}
