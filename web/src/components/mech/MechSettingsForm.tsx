"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MechConfigIO from "@/components/mech/MechConfigIO";

type Cfg = { yellow: number; overload: number; chgDays: number; chgCost: number; needEv: boolean; depts: string[] };
type Stage = { idx: number; code: string; name: string; gate: string; goal: string; pass: string; signers: string[]; days: number; pre: string; projects: number };
type Tpl = { id: string; stage: number; text: string; grp: string; dept: string; req: boolean; grades: string };
const cell = "rounded border bg-white px-2 py-1 text-sm disabled:bg-slate-100";

export default function MechSettingsForm({ admin, cfg, stages, templates }: { admin: boolean; cfg: Cfg; stages: Stage[]; templates: Tpl[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newDept, setNewDept] = useState("");
  const [armDel, setArmDel] = useState<number | null>(null);
  const [armTpl, setArmTpl] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [nt, setNt] = useState({ text: "", grp: "", dept: "", req: true, grades: "AB" });
  const [ns, setNs] = useState({ name: "", code: "", gate: "" });

  const send = async (url: string, method: string, body?: object, msg?: string) => {
    setError("");
    setNotice("");
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "儲存失敗"); return false; }
    if (msg) setNotice(msg);
    router.refresh();
    return true;
  };
  const putCfg = (patch: Partial<Cfg>) => send("/api/mech/settings", "PUT", patch, "已儲存");
  const patchStage = (idx: number, patch: object) => send(`/api/mech/stages/${idx}`, "PATCH", patch, "已儲存");
  const patchTpl = (id: string, patch: object) => send(`/api/mech/templates/${id}`, "PATCH", patch);
  const numField = (key: "yellow" | "overload" | "chgDays" | "chgCost", label: string, hint: string) => (
    <label className="text-sm">{label}
      <input aria-label={label} type="number" min={0} defaultValue={cfg[key]} key={cfg[key]} disabled={!admin} onBlur={(e) => e.target.value !== "" && Number(e.target.value) !== cfg[key] && putCfg({ [key]: Number(e.target.value) })} className={`mt-0.5 w-full ${cell}`} />
      <span className="text-xs text-slate-500">{hint}</span>
    </label>
  );
  const txt = (idx: number, key: keyof Stage, label: string, v: string) => (
    <label className="text-xs">{label}<input aria-label={`${stages.find((s) => s.idx === idx)?.code} ${label}`} defaultValue={v} key={v} disabled={!admin} onBlur={(e) => e.target.value !== v && patchStage(idx, { [key]: e.target.value })} className={`mt-0.5 w-full ${cell}`} /></label>
  );

  return (
    <div className="space-y-4" data-testid="mech-settings">
      {!admin && <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">關卡、模板與參數只有全站管理者可以修改。</div>}
      {(error || notice) && <div className="text-sm">{error && <span role="alert" className="text-red-700">⚠️ {error}</span>}{notice && !error && <span role="status" className="text-green-700">✓ {notice}</span>}</div>}

      <section className="rounded-lg border bg-white p-4" aria-label="參數設定">
        <h2 className="mb-2 font-semibold">參數設定</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {numField("yellow", "黃燈提前天數", "預計完成日前幾天仍未完成轉黃燈")}
          {numField("overload", "人力超載門檻（案數）", "同一人案數超過此值標示超載")}
          {numField("chgDays", "變更：時程門檻（天）", "超過需主管/業務核准")}
          {numField("chgCost", "變更：成本門檻（元）", "超過需主管/業務核准")}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.needEv} disabled={!admin} onChange={(e) => putCfg({ needEv: e.target.checked })} /> 勾選確認項目前，必須先填寫「證據」（報告、記錄或簽核單編號）</label>
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="部門">
        <h2 className="mb-2 font-semibold">部門</h2>
        <div className="flex flex-wrap items-center gap-2">
          {cfg.depts.map((d) => <span key={d} className="rounded-full border px-2 py-0.5 text-sm">{d} <button type="button" disabled={!admin} aria-label={`刪除部門${d}`} onClick={() => putCfg({ depts: cfg.depts.filter((x) => x !== d) })} className="text-slate-400 hover:text-red-600">×</button></span>)}
          <input aria-label="新部門名稱" placeholder="新部門名稱" value={newDept} disabled={!admin} onChange={(e) => setNewDept(e.target.value)} className={`w-32 ${cell}`} />
          <button type="button" disabled={!admin || !newDept.trim()} onClick={async () => { if (await putCfg({ depts: [...cfg.depts, newDept.trim()] })) setNewDept(""); }} className="rounded border px-3 py-1 text-sm disabled:opacity-50">新增</button>
        </div>
      </section>

      <section className="rounded-lg border bg-white p-4" aria-label="關卡與檢核模板">
        <h2 className="mb-1 font-semibold">關卡與檢核模板</h2>
        <p className="mb-3 text-xs text-slate-500">展開每個關卡可修改名稱、簽核單位、通過條件、前置關卡與檢核項目（直接改欄位離開後自動儲存）；可新增關卡（加在最後）與檢核項目，刪除關卡（只能刪最後一個、且沒有專案使用）與檢核項目。「必要」項目與關卡簽核未完成時，案子不能放行到下一關；A / B / C 決定哪些等級的案子要有這一項，某等級在某關卡完全沒有項目時，該等級的案子會自動略過這個關卡。模板修改只影響之後新增的案子，既有案子可在案子裡由管理者按「同步最新模板」。關卡順序牽涉既有專案資料，所以只能新增在最後，也只能刪除沒有被使用的最後一個關卡。</p>
        {stages.map((st) => {
          const items = templates.filter((t) => t.stage === st.idx);
          const pres = st.pre.split(",").filter(Boolean).map(Number);
          return (
            <details key={st.idx} data-testid={`setting-stage-${st.idx}`} className="mb-2 rounded border p-3">
              <summary className="cursor-pointer"><b>{st.code} {st.name}</b> <span className="text-xs text-slate-500">{st.gate && `關卡：${st.gate} · `}檢核 {items.length}（必要 {items.filter((t) => t.req).length}）· 案子 {st.projects}</span></summary>
              <div className="my-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {txt(st.idx, "code", "代號", st.code)}{txt(st.idx, "name", "階段名稱", st.name)}{txt(st.idx, "gate", "關卡名稱", st.gate)}
                <label className="text-xs">簽核單位（用「、」分隔）<input aria-label={`${st.code} 簽核單位`} defaultValue={st.signers.join("、")} key={st.signers.join("、")} disabled={!admin} onBlur={(e) => { const v = e.target.value.split(/[、,，]/).map((x) => x.trim()).filter(Boolean); if (v.join("、") !== st.signers.join("、")) patchStage(st.idx, { signers: v }); }} className={`mt-0.5 w-full ${cell}`} /></label>
              </div>
              <label className="mb-2 block text-xs">預設天數（自動排程用）<input aria-label={`${st.code} 預設天數`} type="number" min={1} defaultValue={st.days} key={st.days} disabled={!admin} onBlur={(e) => Number(e.target.value) >= 1 && Number(e.target.value) !== st.days && patchStage(st.idx, { days: Number(e.target.value) })} className={`mt-0.5 block w-28 ${cell}`} /></label>
              <div className="mb-1 text-xs text-slate-500">前置關卡（要等這些關卡結束後才開始；都不勾＝預設為前一關）</div>
              <div className="mb-3 flex flex-wrap gap-3 text-sm">
                {stages.filter((o) => o.idx !== st.idx).map((o) => (
                  <label key={o.idx} className="flex items-center gap-1"><input type="checkbox" disabled={!admin} aria-label={`${st.code} 前置 ${o.code}`} checked={pres.includes(o.idx)} onChange={(e) => patchStage(st.idx, { pre: (e.target.checked ? [...pres, o.idx] : pres.filter((x) => x !== o.idx)).sort((a, b) => a - b).join(",") })} />{o.code}</label>
                ))}
              </div>
              <div className="grid gap-2">{txt(st.idx, "goal", "階段目標", st.goal)}{txt(st.idx, "pass", "通過條件", st.pass)}</div>
              <div className="my-3 border-t" />
              {items.map((t) => (
                <div key={t.id} className="mb-1 flex flex-wrap items-center gap-2" data-testid="tpl-row">
                  <input aria-label="檢核項目" defaultValue={t.text} key={t.text} disabled={!admin} onBlur={(e) => e.target.value.trim() && e.target.value !== t.text && patchTpl(t.id, { text: e.target.value })} className={`min-w-52 flex-1 ${cell}`} />
                  <input aria-label="群組" placeholder="群組" defaultValue={t.grp} key={t.grp} disabled={!admin} onBlur={(e) => e.target.value !== t.grp && patchTpl(t.id, { grp: e.target.value })} className={`w-28 ${cell}`} />
                  <select aria-label="負責部門" value={t.dept} disabled={!admin} onChange={(e) => patchTpl(t.id, { dept: e.target.value })} className={cell}><option value="">-</option>{[...cfg.depts, ...(t.dept && !cfg.depts.includes(t.dept) ? [t.dept] : [])].map((d) => <option key={d}>{d}</option>)}</select>
                  <label className="flex items-center gap-1 text-sm"><input type="checkbox" disabled={!admin} checked={t.req} onChange={(e) => patchTpl(t.id, { req: e.target.checked })} />必要</label>
                  {["A", "B", "C"].map((g) => (
                    <label key={g} className="flex items-center gap-1 text-sm"><input type="checkbox" disabled={!admin} aria-label={`適用 ${g} 級`} checked={t.grades.includes(g)} onChange={(e) => { const next = ["A", "B", "C"].filter((x) => (x === g ? e.target.checked : t.grades.includes(x))).join(""); if (next) patchTpl(t.id, { grades: next }); }} />{g}</label>
                  ))}
                  <button type="button" disabled={!admin} aria-label={`刪除檢核項目 ${t.text}`} onClick={() => { if (armTpl !== t.id) return setArmTpl(t.id); setArmTpl(null); send(`/api/mech/templates/${t.id}`, "DELETE", undefined, "已刪除檢核項目"); }} className={`rounded border px-2 py-0.5 text-xs ${armTpl === t.id ? "border-red-600 text-red-700" : ""}`}>{armTpl === t.id ? "再按一次確認" : "刪除"}</button>
                </div>
              ))}
              {items.length === 0 && <div className="text-xs text-slate-500">這個關卡沒有檢核項目</div>}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={!admin} onClick={() => { setAddingTo(addingTo === st.idx ? null : st.idx); setNt({ text: "", grp: "", dept: "", req: true, grades: "AB" }); }} className="rounded border px-3 py-1 text-sm">＋ 新增檢核項目</button>
                {st.idx === stages[stages.length - 1].idx && (
                  <button type="button" disabled={!admin} onClick={() => { if (armDel !== st.idx) return setArmDel(st.idx); setArmDel(null); send(`/api/mech/stages/${st.idx}`, "DELETE"); }} className={`rounded border px-3 py-1 text-sm ${armDel === st.idx ? "border-red-600 text-red-700" : ""}`}>{armDel === st.idx ? `再按一次確認刪除（連同 ${items.length} 個檢核項目）` : "刪除關卡"}</button>
                )}
              </div>
              {admin && addingTo === st.idx && (
                <form
                  aria-label={`${st.code} 新增檢核項目`}
                  className="mt-2 flex flex-wrap items-end gap-2 rounded border bg-slate-50 p-2 text-sm"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await send("/api/mech/templates", "POST", { stage: st.idx, ...nt }, "已新增檢核項目")) { setAddingTo(null); }
                  }}
                >
                  <label className="min-w-52 flex-1 text-xs">檢核項目<input aria-label="新檢核項目內容" required maxLength={500} value={nt.text} onChange={(e) => setNt({ ...nt, text: e.target.value })} className={`mt-0.5 w-full ${cell}`} /></label>
                  <label className="text-xs">群組<input aria-label="新檢核項目群組" maxLength={60} value={nt.grp} onChange={(e) => setNt({ ...nt, grp: e.target.value })} className={`mt-0.5 block w-28 ${cell}`} /></label>
                  <label className="text-xs">負責部門<select aria-label="新檢核項目部門" value={nt.dept} onChange={(e) => setNt({ ...nt, dept: e.target.value })} className={`mt-0.5 block ${cell}`}><option value="">-</option>{cfg.depts.map((d) => <option key={d}>{d}</option>)}</select></label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={nt.req} onChange={(e) => setNt({ ...nt, req: e.target.checked })} />必要</label>
                  {["A", "B", "C"].map((g) => (
                    <label key={g} className="flex items-center gap-1"><input type="checkbox" aria-label={`新項目適用 ${g} 級`} checked={nt.grades.includes(g)} onChange={(e) => { const next = ["A", "B", "C"].filter((x) => (x === g ? e.target.checked : nt.grades.includes(x))).join(""); if (next) setNt({ ...nt, grades: next }); }} />{g}</label>
                  ))}
                  <button className="rounded bg-slate-900 px-3 py-1.5 text-white">新增</button>
                  <button type="button" onClick={() => setAddingTo(null)} className="text-slate-500 hover:text-slate-900">取消</button>
                </form>
              )}
            </details>
          );
        })}
        {admin && (
          <form
            aria-label="新增關卡"
            className="mt-3 flex flex-wrap items-end gap-2 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await send("/api/mech/stages", "POST", { name: ns.name.trim(), ...(ns.code.trim() ? { code: ns.code.trim() } : {}), ...(ns.gate.trim() ? { gate: ns.gate.trim() } : {}) }, "已新增關卡（加在最後）")) setNs({ name: "", code: "", gate: "" });
            }}
          >
            <label className="text-xs">新關卡名稱<input aria-label="新關卡名稱" required maxLength={60} value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} className={`mt-0.5 block min-w-48 ${cell}`} /></label>
            <label className="text-xs">代號（可不填，自動 G+序號）<input aria-label="新關卡代號" maxLength={10} value={ns.code} onChange={(e) => setNs({ ...ns, code: e.target.value })} className={`mt-0.5 block w-28 ${cell}`} /></label>
            <label className="text-xs">關卡名稱（檢查點，可不填）<input aria-label="新關卡檢查點" maxLength={60} value={ns.gate} onChange={(e) => setNs({ ...ns, gate: e.target.value })} className={`mt-0.5 block w-40 ${cell}`} /></label>
            <button className="rounded border px-3 py-1.5">新增關卡</button>
          </form>
        )}
      </section>
      {admin && <MechConfigIO />}
    </div>
  );
}
