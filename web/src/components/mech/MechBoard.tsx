"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import GateDialog, { type UnmetInfo } from "./GateDialog";

export type BoardProject = {
  id: string; code: string; name: string; grade: string; stage: number; status: string; pm: string; owner: string; due: string; note: string;
  changes: number; reqTotal: number; reqDone: number; signTotal: number; signDone: number; light: "red" | "yellow" | "green" | ""; remain: string; stay: number;
};
type Stage = { idx: number; code: string; name: string };

const LIGHT_LABEL = { red: "紅", yellow: "黃", green: "綠" } as const;
const LIGHT_CLASS = { red: "bg-red-100 text-red-700", yellow: "bg-amber-100 text-amber-800", green: "bg-green-100 text-green-800" } as const;

export default function MechBoard({ stages, projects, nextCode, userNames }: { stages: Stage[]; projects: BoardProject[]; nextCode: string; userNames: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("");
  const [person, setPerson] = useState("");
  const [lt, setLt] = useState("");
  const [hideDone, setHideDone] = useState(true);
  const [sort, setSort] = useState("due");
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("mech-board-filter") ?? "{}");
      if (typeof s.grade === "string") setGrade(s.grade);
      if (typeof s.person === "string") setPerson(s.person);
      if (typeof s.lt === "string") setLt(s.lt);
      if (typeof s.sort === "string") setSort(s.sort);
      if (typeof s.hideDone === "boolean") setHideDone(s.hideDone);
    } catch {}
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem("mech-board-filter", JSON.stringify({ grade, person, lt, sort, hideDone })); } catch {}
  }, [restored, grade, person, lt, sort, hideDone]);
  const [creating, setCreating] = useState(false);
  const [gate, setGate] = useState<{ id: string; target: number; unmet: UnmetInfo } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const people = [...new Set(projects.flatMap((p) => [p.pm, p.owner]).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase();
  const list = projects
    .filter((p) => !(hideDone && p.status === "已完成") && (!grade || p.grade === grade) && (!person || p.pm === person || p.owner === person) && (!lt || p.light === lt) && (!needle || `${p.code} ${p.name} ${p.note} ${p.pm} ${p.owner}`.toLowerCase().includes(needle)))
    .sort((a, b) =>
      sort === "code" ? a.code.localeCompare(b.code)
      : sort === "name" ? a.name.localeCompare(b.name, "zh-Hant")
      : sort === "progress" ? (a.reqTotal ? a.reqDone / a.reqTotal : 1) - (b.reqTotal ? b.reqDone / b.reqTotal : 1)
      : (a.due || "9999").localeCompare(b.due || "9999"));
  const active = projects.filter((p) => p.status !== "已完成");
  const count = (l: string) => active.filter((p) => p.light === l).length;

  const exportCsv = () => {
    const q2 = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["專案編號", "專案名稱", "等級", "階段", "狀態", "PM", "負責人", "預計完成日", "燈號", "必要確認"], ...list.map((p) => [p.code, p.name, p.grade, stages.find((s) => s.idx === p.stage)?.name ?? "", p.status, p.pm, p.owner, p.due, p.light ? LIGHT_LABEL[p.light] : "", p.reqTotal ? `${p.reqDone}/${p.reqTotal}` : ""])];
    const blob = new Blob(["\ufeff" + rows.map((r) => r.map(q2).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mech-board.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const move = async (id: string, target: number, force?: { reason: string }) => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/mech/projects/${id}/move`, { method: "POST", body: JSON.stringify({ target, ...(force ? { force: true, reason: force.reason } : {}) }) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409 && json.unmet) return setGate({ id, target, unmet: json.unmet });
      if (!res.ok) return setError(json.error ?? "移動失敗");
      setGate(null);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const gateProject = gate ? projects.find((p) => p.id === gate.id) : null;
  const sel = "rounded border bg-white px-2 py-1.5 text-sm";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="search">
        <input type="search" aria-label="搜尋專案" placeholder="搜尋編號、名稱、備註" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-40 flex-1 rounded border bg-white px-3 py-1.5 text-sm" />
        <select aria-label="等級" value={grade} onChange={(e) => setGrade(e.target.value)} className={sel}>
          <option value="">全部等級</option>
          {["A", "B", "C"].map((g) => <option key={g}>{g}</option>)}
        </select>
        <select aria-label="人員" value={person} onChange={(e) => setPerson(e.target.value)} className={sel}>
          <option value="">全部人員</option>
          {people.map((n) => <option key={n}>{n}</option>)}
        </select>
        <select aria-label="燈號" value={lt} onChange={(e) => setLt(e.target.value)} className={sel}>
          <option value="">全部燈號</option>
          {(["red", "yellow", "green"] as const).map((l) => <option key={l} value={l}>{LIGHT_LABEL[l]}燈</option>)}
        </select>
        <select aria-label="排序" value={sort} onChange={(e) => setSort(e.target.value)} className={sel}>
          <option value="due">依到期日</option>
          <option value="code">依編號</option>
          <option value="name">依名稱</option>
          <option value="progress">依必要確認完成度（低→高）</option>
        </select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> 隱藏已完成</label>
        {(q || grade || person || lt || !hideDone || sort !== "due") && <button type="button" onClick={() => { setQ(""); setGrade(""); setPerson(""); setLt(""); setHideDone(true); setSort("due"); }} className="rounded border bg-white px-3 py-1.5 text-sm">清除篩選</button>}
        <button type="button" onClick={exportCsv} className="rounded border bg-white px-3 py-1.5 text-sm">⬇️ 匯出目前清單</button>
        <button type="button" onClick={() => setCreating(true)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white">＋ 新增專案</button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs" data-testid="light-summary">
        {(["red", "yellow", "green"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={lt === l} onClick={() => setLt(lt === l ? "" : l)} className={`rounded-full px-3 py-1 ${LIGHT_CLASS[l]} ${lt === l ? "ring-2 ring-slate-700" : ""}`}>{LIGHT_LABEL[l]}燈 {count(l)}</button>
        ))}
        <span className="py-1 text-slate-500">進行中共 {active.length} 案</span>
      </div>
      {error && <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}

      <div className="grid auto-cols-[minmax(258px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2" data-testid="mech-board">
        {stages.map((s) => {
          const items = list.filter((p) => p.stage === s.idx);
          const reds = items.filter((p) => p.light === "red").length;
          return (
            <section key={s.idx} aria-label={`${s.code} ${s.name}`} data-testid={`stage-${s.idx}`} className="min-h-40 rounded-lg border bg-slate-100 p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("mech-id"); const p = projects.find((x) => x.id === id); if (p && p.stage !== s.idx) move(id, s.idx); }}>
              <h2 className="mb-2 flex items-baseline justify-between gap-2 px-1 text-sm font-bold">
                <span>{s.code} {s.name}</span>
                <span className="text-xs font-normal text-slate-500">{reds > 0 && <span className="mr-1 text-red-600">{reds} 紅燈</span>}{items.length}</span>
              </h2>
              <div className="space-y-2">
                {items.map((p) => (
                  <article key={p.id} draggable data-testid="mech-card" onDragStart={(e) => e.dataTransfer.setData("mech-id", p.id)} className="rounded border bg-white p-2.5 text-sm shadow-sm hover:border-slate-500">
                    <div className="flex items-center justify-between text-xs text-slate-500"><span className="font-mono">{p.code}</span><span className="rounded border px-1 font-mono">{p.grade}</span></div>
                    <Link href={`/mech/${p.id}`} className="my-1 block font-medium break-words hover:underline">{p.name}</Link>
                    <div className="mb-1 flex flex-wrap gap-1 text-xs">
                      {p.light ? <span data-testid="light" className={`rounded-full px-2 ${LIGHT_CLASS[p.light]}`}>{LIGHT_LABEL[p.light]} {p.remain}</span> : <span className="rounded-full border px-2 text-slate-500">{p.status === "已完成" ? "已完成" : "未設日期"}</span>}
                      {p.status !== "進行中" && p.status !== "已完成" && <span className="rounded-full border px-2 text-slate-500">{p.status}</span>}
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                      <span>PM {p.pm || "-"}</span><span>負責 {p.owner || "-"}</span><span>到期 {p.due.replace(/-/g, "/") || "-"}</span>
                      <span>必要確認 {p.reqTotal ? `${p.reqDone}/${p.reqTotal}` : "-"}</span>
                      {p.status !== "已完成" && <span data-testid="stay">停留 {p.stay} 天</span>}
                      {p.signTotal > 0 && <span>簽核 {p.signDone}/{p.signTotal}</span>}
                      {p.changes > 0 && <span>變更 {p.changes} 次</span>}
                    </div>
                    {p.note && <div className="mt-1 text-xs text-slate-500 break-words">{p.note}</div>}
                  </article>
                ))}
                {items.length === 0 && <div className="py-3 text-center text-xs text-slate-400">沒有案子</div>}
              </div>
            </section>
          );
        })}
      </div>

      {creating && <NewProjectDialog nextCode={nextCode} userNames={userNames} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); router.refresh(); }} />}
      {gate && gateProject && (
        <GateDialog
          busy={busy}
          intro={`${gateProject.code} ${gateProject.name} 要從「${stages.find((s) => s.idx === gateProject.stage)?.name}」移到「${stages.find((s) => s.idx === gate.target)?.name}」`}
          unmet={gate.unmet}
          onCancel={() => setGate(null)}
          onOpen={() => router.push(`/mech/${gate.id}`)}
          onForce={(reason) => move(gate.id, gate.target, { reason })}
        />
      )}
    </div>
  );
}

function NewProjectDialog({ nextCode, userNames, onClose, onCreated }: { nextCode: string; userNames: string[]; onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ code: nextCode, name: "", grade: "B", pm: "", owner: "", start: new Date().toISOString().slice(0, 10), due: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/mech/projects", { method: "POST", body: JSON.stringify(f) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error ?? "建立失敗");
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
      <form onSubmit={submit} aria-label="新增專案" className="my-auto w-full max-w-md space-y-3 rounded-lg bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold">新增專案</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label>專案編號<input aria-label="專案編號" value={f.code} onChange={set("code")} required className={inp} /></label>
          <label>等級<select aria-label="等級" value={f.grade} onChange={set("grade")} className={inp}><option>A</option><option>B</option><option>C</option></select></label>
          <label className="col-span-2">專案名稱<input aria-label="專案名稱" value={f.name} onChange={set("name")} required maxLength={200} className={inp} /></label>
          <label>PM<select aria-label="PM" value={f.pm} onChange={set("pm")} className={inp}><option value="">-</option>{userNames.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>負責人<select aria-label="負責人" value={f.owner} onChange={set("owner")} className={inp}><option value="">-</option>{userNames.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>起始日<input aria-label="起始日" type="date" value={f.start} onChange={set("start")} className={inp} /></label>
          <label>預計完成日<input aria-label="預計完成日" type="date" value={f.due} onChange={set("due")} required className={inp} /></label>
        </div>
        <p className="text-xs text-slate-500">建立後會依等級自動產生各關卡的檢核項目。PM、負責人的選項來自「管理 → 使用者」。</p>
        {error && <div role="alert" className="text-sm text-red-700">⚠️ {error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border px-3 py-1.5 text-sm">取消</button>
          <button disabled={busy} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">建立</button>
        </div>
      </form>
    </div>
  );
}
