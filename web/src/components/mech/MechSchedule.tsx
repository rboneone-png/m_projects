"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, autoPlan, cascade, cascadeStages, effectivePre, findCycle, type StagePlan } from "@/lib/mech/plan";

type Stage = { idx: number; code: string; name: string; days: number; pre: string };
type Task = { id: string; name: string; s: string; e: string; owner: string; done: boolean; pre: string[] };
const cell = "rounded border bg-white px-2 py-1 text-sm";
const newId = () => "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** 專案詳情：關卡排程（計畫起迄日）與工作項目（可設前置，前置延後時後面自動順延） */
export default function MechSchedule({ projectId, people, stages, applicable, stage, status, start, plan: initPlan, tasks: initTasks }: {
  projectId: string; people: string[]; stages: Stage[]; applicable: number[]; stage: number; status: string; start: string; plan: StagePlan; tasks: Task[];
}) {
  const router = useRouter();
  const [plan, setPlan] = useState(initPlan);
  const [tasks, setTasks] = useState(initTasks);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [armAuto, setArmAuto] = useState(false);

  const preOf = (i: number) => effectivePre(stages.find((s) => s.idx === i)?.pre ?? "", i, applicable);
  const put = async (url: string, body: object) => {
    setError("");
    const res = await fetch(url, { method: "PUT", body: JSON.stringify(body) });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "儲存失敗"); router.refresh(); return false; }
    router.refresh();
    return true;
  };

  const savePlan = async (next: StagePlan, moved = 0) => {
    setPlan(next);
    if (await put(`/api/mech/projects/${projectId}/plan`, { plan: next }) && moved) setNotice(`後面的 ${moved} 個關卡已自動順延`);
  };
  const setStage = (i: number, f: "s" | "e", v: string) => {
    const cur = plan[i] ?? { s: "", e: "" };
    if (cur[f] === v) return;
    const next: StagePlan = { ...plan, [i]: { ...cur, [f]: v } };
    if (next[i].s && next[i].e && next[i].e < next[i].s) { if (f === "s") next[i].e = next[i].s; else next[i].s = next[i].e; }
    const moved = cascadeStages(next, preOf, applicable, i);
    savePlan(next, moved);
  };
  const auto = () => {
    if (!armAuto && Object.keys(plan).length) return setArmAuto(true);
    setArmAuto(false);
    savePlan(autoPlan(applicable, (i) => stages.find((s) => s.idx === i)?.days ?? 14, preOf, start || new Date().toISOString().slice(0, 10)));
  };

  const saveTasks = async (next: Task[], moved = 0) => {
    setTasks(next);
    if (await put(`/api/mech/projects/${projectId}/tasks`, { tasks: next }) && moved) setNotice(`後面的 ${moved} 個工作項目已自動順延`);
  };
  const edit = (id: string, patch: Partial<Task>) => {
    const next = tasks.map((t) => (t.id === id ? { ...t, ...patch } : { ...t }));
    const cur = next.find((t) => t.id === id)!;
    if (cur.s && cur.e && cur.e < cur.s) { if ("s" in patch) cur.e = cur.s; else cur.s = cur.e; }
    if (findCycle(next)) return setError("前置項目形成了循環，請調整");
    setError("");
    const moved = "s" in patch || "e" in patch ? cascade(next, id) : 0;
    saveTasks(next, moved);
  };
  const preText = (t: Task) => t.pre.map((x) => tasks.findIndex((y) => y.id === x) + 1).filter(Boolean).join(",");
  const parsePre = (text: string, self: string) => [...new Set(text.split(/[,，\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= tasks.length).map((n) => tasks[n - 1].id).filter((id) => id !== self))];

  const stat = (i: number) => (status === "已完成" || i < stage ? "已通過" : i === stage ? "進行中" : "未開始");
  const rows = stages.filter((s) => applicable.includes(s.idx));

  return (
    <section className="space-y-5 rounded-lg border bg-white p-4" aria-label="排程與工作項目" data-testid="mech-schedule">
      {(error || notice) && <div className="text-sm">{error && <span role="alert" className="text-red-700">⚠️ {error}</span>}{notice && !error && <span role="status" className="text-green-700">✓ {notice}</span>}</div>}
      <div>
        <h2 className="mb-1 font-semibold">關卡排程與關連</h2>
        <p className="mb-2 text-xs text-slate-500">設定各關卡的計畫起迄日。前置關卡預設為前一關；前置關卡延後時，後面的關卡會自動順延。在「甘特圖」分頁展開案子可看到關卡條與連線。</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="p-1">關卡</th><th>前置</th><th>開始</th><th>結束</th><th>狀態</th></tr></thead>
            <tbody>
              {rows.map((s) => {
                const v = plan[s.idx] ?? { s: "", e: "" };
                return (
                  <tr key={s.idx} className="border-t" data-testid="plan-row">
                    <td className="p-1">{s.code} {s.name}</td>
                    <td className="text-xs text-slate-500">{preOf(s.idx).map((a) => stages.find((x) => x.idx === a)?.code).join("、") || "-"}</td>
                    <td><input type="date" aria-label={`${s.code} 開始日`} defaultValue={v.s} key={`s${v.s}`} onBlur={(e) => setStage(s.idx, "s", e.target.value)} className={cell} /></td>
                    <td><input type="date" aria-label={`${s.code} 結束日`} defaultValue={v.e} key={`e${v.e}`} onBlur={(e) => setStage(s.idx, "e", e.target.value)} className={cell} /></td>
                    <td>{stat(s.idx)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={auto} className={`rounded border px-3 py-1 ${armAuto ? "border-red-600 text-red-700" : ""}`}>{armAuto ? "再按一次確認（覆蓋現有排程）" : "依關連自動排程"}</button>
          <span className="text-xs text-slate-500">從案子起始日開始，依各關卡「預設天數」與前置關係排出日期。</span>
        </div>
      </div>

      <div>
        <h2 className="mb-1 font-semibold">工作項目與關連（{tasks.length}）</h2>
        <p className="mb-2 text-xs text-slate-500">「前置」填其他項目的編號（例如 2,3），表示要等它們結束後才能開始；前置項目延後時，後面的項目會自動順延。</p>
        {tasks.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th className="p-1">#</th><th>工作項目</th><th>開始</th><th>結束</th><th>負責人</th><th>前置</th><th>完成</th><th /></tr></thead>
              <tbody>
                {tasks.map((t, i) => (
                  <tr key={t.id} className="border-t" data-testid="task-row">
                    <td className="p-1 font-mono">{i + 1}</td>
                    <td><input aria-label="工作項目名稱" defaultValue={t.name} maxLength={200} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && edit(t.id, { name: e.target.value.trim() })} className={`${cell} min-w-40`} /></td>
                    <td><input type="date" aria-label={`${i + 1} 開始日`} defaultValue={t.s} key={`s${t.s}`} onBlur={(e) => e.target.value !== t.s && edit(t.id, { s: e.target.value })} className={cell} /></td>
                    <td><input type="date" aria-label={`${i + 1} 結束日`} defaultValue={t.e} key={`e${t.e}`} onBlur={(e) => e.target.value !== t.e && edit(t.id, { e: e.target.value })} className={cell} /></td>
                    <td><select aria-label={`${i + 1} 負責人`} value={t.owner} onChange={(e) => e.target.value !== t.owner && edit(t.id, { owner: e.target.value })} className={`${cell} w-28`}><option value="">-</option>{[...people, ...(t.owner && !people.includes(t.owner) ? [t.owner] : [])].map((n) => <option key={n}>{n}</option>)}</select></td>
                    <td><input aria-label={`${i + 1} 前置項目編號`} defaultValue={preText(t)} key={`p${preText(t)}`} onBlur={(e) => { const next = parsePre(e.target.value, t.id); if (next.join() !== t.pre.join()) edit(t.id, { pre: next }); }} className={`${cell} w-20`} /></td>
                    <td><input type="checkbox" aria-label={`${i + 1} 完成`} checked={t.done} onChange={(e) => edit(t.id, { done: e.target.checked })} /></td>
                    <td><button type="button" onClick={() => saveTasks(tasks.filter((x) => x.id !== t.id).map((x) => ({ ...x, pre: x.pre.filter((p) => p !== t.id) })))} className="rounded border px-2 py-0.5 text-xs">刪除</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button type="button" onClick={() => { const base = plan[stage]?.s ?? start; saveTasks([...tasks, { id: newId(), name: `工作項目 ${tasks.length + 1}`, s: base, e: base ? addDays(base, 6) : "", owner: "", done: false, pre: [] }]); }} className="mt-2 rounded border px-3 py-1 text-sm">＋ 新增工作項目</button>
      </div>
    </section>
  );
}
