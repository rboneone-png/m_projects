"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { addDays, cascade, cascadeStages, diffDays, effectivePre, isDate, type StagePlan } from "@/lib/mech/plan";

type Task = { id: string; name: string; s: string; e: string; owner: string; done: boolean; pre: string[] };
export type GanttProject = {
  id: string; code: string; name: string; grade: string; stage: number; status: string; pm: string; owner: string; start: string; due: string;
  light: "red" | "yellow" | "green" | ""; pct: number; applicable: number[]; plan: StagePlan; tasks: Task[];
  changes: { no: string; date: string; content: string; days: number }[];
};
type Stage = { idx: number; code: string; name: string; days: number; pre: string };
type Zoom = "week" | "month" | "quarter";
const PPD: Record<Zoom, number> = { week: 14, month: 5, quarter: 2 };
const RH = 40;
const BAR: Record<string, string> = {
  red: "bg-red-100 text-red-700 border-red-600", yellow: "bg-amber-100 text-amber-800 border-amber-600", green: "bg-green-100 text-green-800 border-green-600",
  none: "bg-slate-100 text-slate-500 border-slate-300",
};
type Drag = { kind: "project" | "stage" | "task"; pid: string; ref: string; mode: "move" | "l" | "r"; x0: number; s: string; e: string; moved: boolean };

export default function MechGantt({ today, stages, projects: initial }: { today: string; stages: Stage[]; projects: GanttProject[] }) {
  const router = useRouter();
  const [projects, setProjects] = useState(initial);
  const [zoom, setZoom] = useState<Zoom>("month");
  const [person, setPerson] = useState("");
  const [grade, setGrade] = useState("");
  const [hideDone, setHideDone] = useState(true);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const drag = useRef<Drag | null>(null);
  const ppd = PPD[zoom];

  const list = projects
    .filter((p) => !(hideDone && p.status === "已完成") && (!grade || p.grade === grade) && (!person || p.pm === person || p.owner === person))
    .sort((a, b) => (a.start || a.due || "9999").localeCompare(b.start || b.due || "9999"));
  const people = [...new Set(projects.flatMap((p) => [p.pm, p.owner]).filter(Boolean))].sort();

  const dates = [today];
  for (const p of list) {
    dates.push(p.start, p.due);
    if (open.has(p.id)) { for (const t of p.tasks) dates.push(t.s, t.e); for (const v of Object.values(p.plan)) dates.push(v.s, v.e); }
  }
  const valid = dates.filter((d) => d && isDate(d)).sort();
  const d0 = addDays(valid[0], -7), d1 = addDays(valid[valid.length - 1], 21);
  const W = (diffDays(d0, d1) + 1) * ppd;
  const X = (d: string) => diffDays(d0, d) * ppd;
  const months: { x: number; t: string }[] = [];
  for (let c = new Date(d0 + "T00:00:00Z"); c <= new Date(d1 + "T00:00:00Z"); c = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1))) {
    const first = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + (c.getUTCDate() > 1 ? 1 : 0), 1));
    if (first > new Date(d1 + "T00:00:00Z")) break;
    const iso = first.toISOString().slice(0, 10);
    if (!months.some((m) => m.x === X(iso))) months.push({ x: X(iso), t: `${first.getUTCFullYear()}/${first.getUTCMonth() + 1}` });
    c = first;
  }

  const persist = async (url: string, method: string, body: object) => {
    const res = await fetch(url, { method, body: JSON.stringify(body) });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "儲存失敗"); router.refresh(); return false; }
    return true;
  };

  /** 拖曳過程中套用到本機狀態（含順延）；放開時才存 */
  const apply = (p: GanttProject, d: Drag, s: string, e: string): GanttProject => {
    if (d.kind === "project") return { ...p, start: s, due: e };
    if (d.kind === "stage") {
      const plan: StagePlan = { ...p.plan, [d.ref]: { s, e } };
      const pre = (i: number) => effectivePre(stages.find((x) => x.idx === i)?.pre ?? "", i, p.applicable);
      cascadeStages(plan, pre, p.applicable, Number(d.ref));
      return { ...p, plan };
    }
    const tasks = p.tasks.map((t) => (t.id === d.ref ? { ...t, s, e } : { ...t }));
    cascade(tasks, d.ref);
    return { ...p, tasks };
  };

  const onDown = (ev: React.PointerEvent, p: GanttProject, kind: Drag["kind"], ref: string, s: string, e: string) => {
    const target = ev.target as HTMLElement;
    const mode = target.dataset.h === "l" ? "l" : target.dataset.h === "r" ? "r" : "move";
    drag.current = { kind, pid: p.id, ref, mode, x0: ev.clientX, s, e, moved: false };
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    ev.preventDefault();
  };
  const onMove = (ev: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const delta = Math.round((ev.clientX - d.x0) / ppd);
    if (delta === 0 && !d.moved) return;
    d.moved = true;
    let s = d.s, e = d.e;
    if (d.mode === "move") { s = addDays(d.s, delta); e = addDays(d.e, delta); }
    else if (d.mode === "l") { s = addDays(d.s, delta); if (s > e) s = e; }
    else { e = addDays(d.e, delta); if (e < s) e = s; }
    setProjects((ps) => ps.map((p) => (p.id === d.pid ? apply(initialOf(ps, p, d), d, s, e) : p)));
  };
  // 拖曳時每次都從「拖曳開始前」的狀態重算，避免順延累積
  const base = useRef<Record<string, GanttProject>>({});
  const initialOf = (_ps: GanttProject[], p: GanttProject, d: Drag) => {
    if (!base.current[d.pid]) base.current[d.pid] = p;
    return base.current[d.pid];
  };
  const onUp = async (ev: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    (ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId);
    delete base.current[d.pid];
    if (!d.moved) return;
    setError("");
    const p = projectsRef.current.find((x) => x.id === d.pid)!;
    ignoreClick.current = true;
    setTimeout(() => (ignoreClick.current = false), 0);
    if (d.kind === "project") await persist(`/api/mech/projects/${p.id}`, "PATCH", { start: p.start, due: p.due });
    else if (d.kind === "stage") await persist(`/api/mech/projects/${p.id}/plan`, "PUT", { plan: p.plan });
    else await persist(`/api/mech/projects/${p.id}/tasks`, "PUT", { tasks: p.tasks });
    router.refresh();
  };
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const ignoreClick = useRef(false);

  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sel = "rounded border bg-white px-2 py-1.5 text-sm";

  const bar = (p: GanttProject, kind: Drag["kind"], ref: string, s: string, e: string, cls: string, label: string, title: string, fill?: number, small?: boolean) => {
    if (!s || !e || !isDate(s) || !isDate(e)) return null;
    const w = Math.max((diffDays(s, e) + 1) * ppd, 6);
    return (
      <div
        key={`${kind}-${ref}`}
        data-testid={`bar-${kind}`}
        data-s={s}
        data-e={e}
        onPointerDown={(ev) => onDown(ev, p, kind, ref, s, e)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        title={title}
        className={`absolute cursor-grab touch-none select-none overflow-hidden whitespace-nowrap rounded border px-1.5 text-[11px] ${small ? "top-2.5 h-5 leading-5" : "top-2 h-[22px] leading-[22px]"} ${BAR[cls]}`}
        style={{ left: X(s), width: w }}
      >
        {fill !== undefined && <i className="absolute inset-y-0 left-0 bg-current opacity-30" style={{ width: `${fill}%` }} />}
        <em className="relative not-italic">{w > 90 ? label : ""}</em>
        <b data-h="l" aria-hidden className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize" />
        <b data-h="r" aria-hidden className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />
      </div>
    );
  };
  const grid = (
    <>
      {months.map((m) => <div key={m.x} className="absolute inset-y-0 border-l" style={{ left: m.x }} />)}
      <div className="absolute inset-y-0 z-[2] w-0.5 bg-blue-600" style={{ left: X(today) }} />
    </>
  );

  return (
    <div className="space-y-3" data-testid="mech-gantt">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="縮放" value={zoom} onChange={(e) => setZoom(e.target.value as Zoom)} className={sel}><option value="week">週檢視</option><option value="month">月檢視</option><option value="quarter">季檢視</option></select>
        <select aria-label="人員" value={person} onChange={(e) => setPerson(e.target.value)} className={sel}><option value="">全部人員</option>{people.map((n) => <option key={n}>{n}</option>)}</select>
        <select aria-label="等級" value={grade} onChange={(e) => setGrade(e.target.value)} className={sel}><option value="">全部等級</option>{["A", "B", "C"].map((g) => <option key={g}>{g}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> 隱藏已完成</label>
        <button type="button" onClick={() => setOpen(open.size ? new Set() : new Set(list.map((p) => p.id)))} className="rounded border px-2 py-1 text-sm">全部展開 / 收合</button>
        {error && <span role="alert" className="text-sm text-red-700">⚠️ {error}</span>}
      </div>

      {list.length === 0 ? <div className="rounded-lg border bg-white p-4 text-sm">沒有符合條件的案子</div> : (
        <div className="max-h-[72vh] overflow-auto rounded-lg border bg-white">
          <div className="min-w-max">
            <div className="sticky top-0 z-[4] flex border-b bg-slate-50">
              <div className="sticky left-0 z-[5] w-[230px] flex-none border-r bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500">專案</div>
              <div className="relative h-[30px] flex-none" style={{ width: W }}>
                {months.map((m) => <div key={m.x} className="absolute inset-y-0 border-l px-1 py-1.5 text-[11px] text-slate-500" style={{ left: m.x }}>{m.t}</div>)}
                <div className="absolute inset-y-0 w-0.5 bg-blue-600" style={{ left: X(today) }} />
              </div>
            </div>
            {list.map((p) => {
              const isOpen = open.has(p.id);
              const cls = p.light || "none";
              const stageRows = p.applicable.map((i) => {
                const st = stages.find((x) => x.idx === i)!;
                const v = p.plan[String(i)] ?? { s: "", e: "" };
                const done = p.status === "已完成" || i < p.stage, cur = i === p.stage && p.status !== "已完成";
                return { i, st, v, done, cur, cls: done ? "none" : v.e && v.e < today ? "red" : cur ? "green" : "yellow" };
              });
              return (
                <div key={p.id} data-testid="gantt-project">
                  <div className="flex border-b hover:bg-slate-50">
                    <div className="sticky left-0 z-[3] w-[230px] flex-none overflow-hidden border-r bg-white px-2.5 py-1">
                      <b className="block truncate text-[13px]"><button type="button" aria-label={`${isOpen ? "收合" : "展開"}關卡與工作項目`} aria-expanded={isOpen} onClick={() => toggle(p.id)} className="mr-1 rounded border px-1.5 text-xs">{isOpen ? "▾" : "▸"}</button><Link href={`/mech/${p.id}`} className="hover:underline">{p.name}</Link></b>
                      <span className="block truncate text-[11px] text-slate-500">{p.code} · {stages.find((s) => s.idx === p.stage)?.code} · {p.pm || "未指定"}{p.tasks.length ? ` · ${p.tasks.length} 項工作` : ""}</span>
                    </div>
                    <div className="relative h-10 flex-none" style={{ width: W }}>
                      {grid}
                      {p.start && p.due
                        ? bar(p, "project", p.id, p.start, p.due, cls, `${stages.find((s) => s.idx === p.stage)?.code ?? ""} · ${p.pct}%`, `${p.code} ${p.name} | ${p.start} → ${p.due} | 必要項目 ${p.pct}%`, p.pct)
                        : p.due && isDate(p.due) ? <div className={`absolute top-2.5 h-5 w-3 rounded border ${BAR[cls]}`} style={{ left: X(p.due) - 6 }} title={`${p.name}：未設起始日，預計 ${p.due}`} /> : null}
                      {p.changes.filter((c) => c.date >= d0 && c.date <= d1).map((c) => <span key={c.no} className="absolute top-px z-[2] text-[11px] text-red-600" style={{ left: X(c.date) - 4 }} title={`${c.no} ${c.content}${c.days ? `（+${c.days} 天）` : ""}`}>◆</span>)}
                    </div>
                  </div>
                  {isOpen && (
                    <div className="bg-slate-50" data-testid="gantt-sub">
                      <SubBlock title="關卡" rows={stageRows.map((r) => ({
                        key: String(r.i), label: `${r.st.code} ${r.st.name}`,
                        meta: `${r.done ? "已通過" : r.cur ? "進行中" : "未開始"}${r.v.s ? ` · ${r.v.s.replace(/-/g, "/")}→${r.v.e.replace(/-/g, "/")}` : " · 未排程"}`,
                        node: bar(p, "stage", String(r.i), r.v.s, r.v.e, r.cls, `${r.st.code} ${r.st.name}`, `${r.st.code} ${r.st.name} | ${r.v.s} → ${r.v.e}`, r.done ? 100 : undefined, true),
                        s: r.v.s, e: r.v.e,
                      }))} edges={stageRows.flatMap((r, k) => effectivePre(r.st.pre, r.i, p.applicable).map((a) => [stageRows.findIndex((x) => x.i === a), k] as [number, number]).filter(([a]) => a >= 0))} X={X} ppd={ppd} W={W} grid={grid} />
                      {p.tasks.length > 0 && (
                        <SubBlock title="工作項目" rows={p.tasks.map((t, i) => ({
                          key: t.id, label: `${i + 1}. ${t.name}`, meta: `${t.owner || "未指定"}${t.pre.length ? ` · 前置 ${t.pre.map((x) => p.tasks.findIndex((y) => y.id === x) + 1).filter(Boolean).join(",")}` : ""}`,
                          node: bar(p, "task", t.id, t.s, t.e, t.done ? "none" : t.e && t.e < today ? "red" : t.s && t.s <= today ? "green" : "yellow", `${i + 1}. ${t.name}`, `${t.name} | ${t.s} → ${t.e}`, t.done ? 100 : undefined, true),
                          s: t.s, e: t.e,
                        }))} edges={p.tasks.flatMap((t, i) => t.pre.map((x) => [p.tasks.findIndex((y) => y.id === x), i] as [number, number]).filter(([a]) => a >= 0))} X={X} ppd={ppd} W={W} grid={grid} />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">色條：起始日 → 預計完成日，顏色同燈號（紅逾期、黃將到期、綠正常、灰已完成或未設）；深色填滿是必要項目完成比例；◆ 變更申請；▸ 展開關卡與工作項目，箭頭為前置關連（紅色＝排程衝突）；藍線是今天。拖曳色條可移動，拖曳兩端可調整起迄日，前置項目延後時後面會自動順延。關卡與工作項目的日期在專案詳情頁編輯。</p>
    </div>
  );
}

type SubRow = { key: string; label: string; meta: string; node: React.ReactNode; s: string; e: string };
function SubBlock({ title, rows, edges, X, ppd, W, grid }: { title: string; rows: SubRow[]; edges: [number, number][]; X: (d: string) => number; ppd: number; W: number; grid: React.ReactNode }) {
  if (!rows.length) return null;
  return (
    <div className="relative">
      <div className="sticky left-0 h-[22px] border-b bg-slate-50 px-2.5 text-[11px] font-semibold leading-[22px] text-slate-500">{title}</div>
      {rows.map((r) => (
        <div key={r.key} className="flex border-b" style={{ height: RH }}>
          <div className="sticky left-0 z-[3] w-[230px] flex-none overflow-hidden border-r bg-slate-50 py-1 pl-6 pr-2"><b className="block truncate text-[13px]">{r.label}</b><span className="block truncate text-[11px] text-slate-500">{r.meta}</span></div>
          <div className="relative flex-none" style={{ width: W, height: RH }}>{grid}{r.node}</div>
        </div>
      ))}
      <svg aria-hidden style={{ position: "absolute", left: 230, top: 22, width: W, height: rows.length * RH, pointerEvents: "none", zIndex: 2 }}>
        <defs>
          <marker id="ahn" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7z" fill="#64748b" /></marker>
          <marker id="ahr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7z" fill="#dc2626" /></marker>
        </defs>
        {edges.map(([a, b], i) => {
          const A = rows[a], B = rows[b];
          if (!A?.e || !B?.s || !isDate(A.e) || !isDate(B.s)) return null;
          const x1 = X(A.e) + ppd, y1 = a * RH + RH / 2, x2 = X(B.s), y2 = b * RH + RH / 2, bad = B.s <= A.e;
          return <path key={i} d={`M${x1} ${y1} H${x1 + 6} V${y2} H${x2 - 1}`} fill="none" stroke={bad ? "#dc2626" : "#64748b"} strokeWidth="1.4" markerEnd={`url(#ah${bad ? "r" : "n"})`} />;
        })}
      </svg>
    </div>
  );
}
