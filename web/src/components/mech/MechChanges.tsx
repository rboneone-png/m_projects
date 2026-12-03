"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CHANGE_CHECKS, CHANGE_TYPES } from "@/lib/mech/defaults";
import { CHANGE_STATUSES, changeLevel, changeProgress } from "@/lib/mech/change";

type Change = {
  id: string; no: string; projectCode: string; date: string; by: string; ctype: string; content: string; reason: string;
  days: number; cost: number; remold: string; status: string; approver: string; ck: boolean[];
};
type Proj = { id: string; code: string; name: string };
const cell = "w-28 rounded border bg-white px-2 py-1 text-sm";

type Limits = { days: number; cost: number };

export default function MechChanges({ changes: initial, projects, initialProjectId, limits }: { changes: Change[]; projects: Proj[]; initialProjectId?: string; limits: Limits }) {
  const router = useRouter();
  const [changes, setChanges] = useState(initial);
  const [creating, setCreating] = useState(!!initialProjectId);
  const [ckNo, setCkNo] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fProject, setFProject] = useState("");
  const [fq, setFq] = useState("");
  const needle = fq.trim().toLowerCase();
  const shown = changes.filter((c) => (!fStatus || c.status === fStatus) && (!fProject || c.projectCode === fProject) && (!needle || `${c.no} ${c.content} ${c.reason} ${c.by}`.toLowerCase().includes(needle)));
  const codes = [...new Set(changes.map((c) => c.projectCode))].sort();

  const patch = async (c: Change, body: Partial<Pick<Change, "ctype" | "status" | "approver" | "ck">>) => {
    setError("");
    const prev = changes;
    setChanges(changes.map((x) => (x.id === c.id ? { ...x, ...body } : x)));
    const res = await fetch(`/api/mech/changes/${c.id}`, { method: "PATCH", body: JSON.stringify(body) });
    if (!res.ok) {
      setChanges(prev);
      setError((await res.json().catch(() => ({}))).error ?? "儲存失敗");
      return;
    }
    router.refresh();
  };
  const ckChange = changes.find((c) => c.no === ckNo);

  return (
    <div className="space-y-3" data-testid="mech-changes">
      <div className="rounded-lg border bg-white p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-semibold">變更申請單</h2>
          <button type="button" onClick={() => setCreating(true)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white">＋ 新增變更</button>
        </div>
        <p className="mb-3 text-sm text-slate-500">規格凍結後的修改一律登錄。時程超過 {limits.days} 天、成本超過 {limits.cost.toLocaleString()} 元或需要修模，須由主管/業務核准。每筆變更另有 {CHANGE_CHECKS.length} 項確認（變更管理檢查），按「確認項目」勾選。</p>
        {error && <div role="alert" className="mb-2 text-sm text-red-700">⚠️ {error}</div>}
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm" role="search">
          <input type="search" aria-label="搜尋變更" placeholder="搜尋編號、內容、原因、提出人" value={fq} onChange={(e) => setFq(e.target.value)} className="min-w-40 flex-1 rounded border bg-white px-2 py-1" />
          <select aria-label="狀態篩選" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="rounded border bg-white px-2 py-1"><option value="">所有狀態</option>{CHANGE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <select aria-label="專案篩選" value={fProject} onChange={(e) => setFProject(e.target.value)} className="rounded border bg-white px-2 py-1"><option value="">所有專案</option>{codes.map((c) => <option key={c}>{c}</option>)}</select>
          <span className="text-xs text-slate-500" data-testid="change-count">{shown.length}/{changes.length} 筆</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr><th className="p-2">編號</th><th>專案</th><th>日期</th><th>提出人</th><th>類型</th><th>變更內容 / 原因</th><th className="text-right">天</th><th className="text-right">成本</th><th>修模</th><th>核准層級</th><th>狀態</th><th>核准人</th><th>必要確認</th></tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} data-testid="change-row" className="border-t align-top">
                  <td className="p-2 font-mono">{c.no}</td>
                  <td className="font-mono">{c.projectCode}</td>
                  <td className="font-mono">{c.date.replace(/-/g, "/")}</td>
                  <td>{c.by}</td>
                  <td>
                    <select aria-label={`${c.no} 變更類型`} value={c.ctype} onChange={(e) => patch(c, { ctype: e.target.value })} className={cell}>
                      <option value="">-</option>{CHANGE_TYPES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                  </td>
                  <td className="max-w-xs">{c.content}<div className="text-xs text-slate-500">{c.reason}</div></td>
                  <td className="text-right font-mono">{c.days}</td>
                  <td className="text-right font-mono">{c.cost.toLocaleString()}</td>
                  <td>{c.remold}</td>
                  <td>{changeLevel(c, limits) === "PM 核准" ? "PM 核准" : <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800">{changeLevel(c, limits)}</span>}</td>
                  <td>
                    <select aria-label={`${c.no} 核准狀態`} value={c.status} onChange={(e) => patch(c, { status: e.target.value })} className={cell}>
                      {CHANGE_STATUSES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                  </td>
                  <td><input aria-label={`${c.no} 核准人`} defaultValue={c.approver} maxLength={60} onBlur={(e) => e.target.value !== c.approver && patch(c, { approver: e.target.value })} className={cell} /></td>
                  <td><button type="button" onClick={() => setCkNo(c.no)} className="rounded border px-2 py-0.5 text-xs">確認項目 <span className="font-mono">{changeProgress(c.ck)}</span></button></td>
                </tr>
              ))}
              {changes.length === 0 && <tr><td colSpan={13} className="p-4 text-center text-slate-400">尚無變更紀錄</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {creating && <NewChange projects={projects} limits={limits} initialProjectId={initialProjectId} onClose={() => setCreating(false)} onCreated={() => window.location.assign("/mech/changes")} />}

      {ckChange && (
        <div className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
          <div role="dialog" aria-label="變更確認項目" className="my-auto w-full max-w-md space-y-2 rounded-lg bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div><div className="font-mono text-xs text-slate-500">{ckChange.no} · {ckChange.projectCode}</div><h2 className="text-lg font-bold">變更確認項目</h2></div>
              <button type="button" onClick={() => setCkNo(null)} className="rounded border px-3 py-1 text-sm">關閉</button>
            </div>
            <p className="text-xs text-slate-500">{ckChange.content}{ckChange.ctype && `（類型：${ckChange.ctype}）`}。任何人、機、料、法、環的變更，都可能讓已驗證的結果失效，變更前必須評估、驗證、核准。</p>
            {CHANGE_CHECKS.map((t, k) => (
              <label key={k} className="flex items-start gap-2 text-sm">
                <input type="checkbox" aria-label={t.text} checked={ckChange.ck[k]} onChange={(e) => patch(ckChange, { ck: ckChange.ck.map((v, i) => (i === k ? e.target.checked : v)) })} className="mt-1" />
                <span className="flex-1">{t.text}</span>
                <span className={`rounded-full px-2 text-xs ${t.req ? "bg-blue-100 text-blue-800" : "border text-slate-500"}`}>{t.req ? "必要" : "建議"}</span>
              </label>
            ))}
            <p className="text-xs text-slate-500">必要項目完成 <span data-testid="ck-progress">{changeProgress(ckChange.ck)}</span></p>
          </div>
        </div>
      )}
    </div>
  );
}

function NewChange({ projects, limits, initialProjectId, onClose, onCreated }: { projects: Proj[]; limits: Limits; initialProjectId?: string; onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ projectId: initialProjectId ?? projects[0]?.id ?? "", by: "", ctype: CHANGE_TYPES[0], content: "", reason: "", days: "0", cost: "0", remold: "否" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const level = changeLevel({ days: Number(f.days) || 0, cost: Number(f.cost) || 0, remold: f.remold }, limits);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/mech/changes", { method: "POST", body: JSON.stringify({ ...f, days: Number(f.days) || 0, cost: Number(f.cost) || 0 }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "送出失敗");
      onCreated();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };
  const inp = "mt-0.5 w-full rounded border px-2 py-1.5";
  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <form onSubmit={submit} aria-label="新增變更申請" className="my-auto w-full max-w-md space-y-3 rounded-lg bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold">新增變更申請</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="col-span-2">專案<select aria-label="專案" value={f.projectId} onChange={set("projectId")} required className={inp}>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
          <label>提出人<input aria-label="提出人" value={f.by} onChange={set("by")} required className={inp} /></label>
          <label>變更類型<select aria-label="變更類型" value={f.ctype} onChange={set("ctype")} className={inp}>{CHANGE_TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="col-span-2">變更內容<textarea aria-label="變更內容" value={f.content} onChange={set("content")} required placeholder="例如：孔位 A 右移 0.5 mm" className={inp} /></label>
          <label className="col-span-2">變更原因<input aria-label="變更原因" value={f.reason} onChange={set("reason")} required className={inp} /></label>
          <label>時程影響（天）<input aria-label="時程影響" type="number" min={0} value={f.days} onChange={set("days")} className={inp} /></label>
          <label>成本影響（元）<input aria-label="成本影響" type="number" min={0} value={f.cost} onChange={set("cost")} className={inp} /></label>
          <label className="col-span-2">是否需修模<select aria-label="是否需修模" value={f.remold} onChange={set("remold")} className={inp}><option>否</option><option>是</option></select></label>
        </div>
        <p className="text-xs text-slate-500" data-testid="new-level">核准層級：{level}</p>
        {error && <div role="alert" className="text-sm text-red-700">⚠️ {error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border px-3 py-1.5 text-sm">取消</button>
          <button disabled={busy} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">送出申請</button>
        </div>
      </form>
    </div>
  );
}
