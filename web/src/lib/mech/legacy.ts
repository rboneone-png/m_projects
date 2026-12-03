import { GRADES, STATUSES } from "./gate";
import { normDate } from "./csvio";

// 原「機構件專案看板」成品的備份 JSON（exportState／單機版 localStorage）轉成本系統的資料
const OLD_MAP = [0, 1, 1, 3, 6, 7]; // 舊版 6 階段 → 9 關卡

export type LegacyCheck = { stage: number; grp: string; text: string; dept: string; req: boolean; ev: string; done: boolean };
export type LegacyProject = { code: string; name: string; grade: string; stage: number; status: string; pm: string; owner: string; start: string; due: string; note: string; packed: boolean; checks: LegacyCheck[]; sign: Record<string, { by: Record<string, string>; date: string; note: string }>; log: { d: string; t: string }[] };
export type LegacyChange = { no: string; code: string; date: string; by: string; ctype: string; content: string; reason: string; days: number; cost: number; remold: string; status: string; approver: string; adate: string; ck: boolean[] };
export type LegacyParsed = { projects: LegacyProject[]; changes: LegacyChange[]; people: Record<string, string>; errors: string[] };

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function parseLegacy(input: unknown, stageCount: number): LegacyParsed {
  const o = rec(input);
  const errors: string[] = [];
  if (!Array.isArray(o.projects)) return { projects: [], changes: [], people: {}, errors: ["不是有效的備份檔（找不到 projects）"] };
  const packed = o.tplV === 1;
  const cap = (i: number) => Math.max(0, Math.min(i, stageCount - 1));
  const mp = (i: number) => cap(packed ? i : OLD_MAP[Math.min(Math.max(i, 0), OLD_MAP.length - 1)]);
  const seen = new Set<string>();
  const projects: LegacyProject[] = [];
  o.projects.forEach((raw, i) => {
    const p = rec(raw);
    const code = str(p.id, 40).trim(), name = str(p.name, 200).trim();
    if (!name) return void errors.push(`第 ${i + 1} 個專案沒有名稱，已略過`);
    if (code && seen.has(code)) return void errors.push(`專案編號重複：${code}，已略過`);
    if (code) seen.add(code);
    const grade = (GRADES as readonly string[]).includes(str(p.grade)) ? str(p.grade) : "B";
    const status = (STATUSES as readonly string[]).includes(str(p.status)) ? str(p.status) : "進行中";
    const checks: LegacyCheck[] = (Array.isArray(p.checks) ? p.checks : []).map((c) => rec(c)).filter((c) => str(c.text).trim()).map((c) => ({ stage: mp(int(c.stage)), grp: str(c.grp, 60), text: str(c.text, 500), dept: str(c.dept, 30), req: c.req !== false, ev: str(c.ev, 500), done: !!c.done }));
    const sign: LegacyProject["sign"] = {};
    if (packed) for (const [k, v] of Object.entries(rec(p.sign))) {
      const r = rec(v);
      const by = Object.fromEntries(Object.entries(rec(r.by)).filter(([, n]) => typeof n === "string" && n).map(([u, n]) => [u, str(n, 60)]));
      if (Object.keys(by).length || r.date || r.note) sign[String(mp(int(k)))] = { by, date: str(r.date, 10), note: str(r.note, 500) };
    }
    projects.push({ code, name, grade, stage: mp(int(p.stage)), status, pm: str(p.pm, 60), owner: str(p.owner, 60), start: normDate(str(p.start)) ?? "", due: normDate(str(p.due)) ?? "", note: str(p.note), packed, checks, sign, log: (Array.isArray(p.log) ? p.log : []).map((l) => rec(l)).map((l) => ({ d: str(l.d, 10), t: str(l.t, 500) })).filter((l) => l.t) });
  });
  const changes: LegacyChange[] = (Array.isArray(o.changes) ? o.changes : []).map((raw) => rec(raw)).filter((c) => str(c.no) && str(c.content).trim()).map((c) => ({
    no: str(c.no, 40), code: str(c.pid, 40), date: normDate(str(c.date)) ?? "", by: str(c.by, 60), ctype: str(c.ctype, 20), content: str(c.content), reason: str(c.reason), days: Math.max(0, int(c.days)), cost: Math.max(0, int(c.cost)),
    remold: c.remold === "是" ? "是" : "否", status: ["待核准", "已核准", "退回"].includes(str(c.status)) ? str(c.status) : "待核准", approver: str(c.approver, 60), adate: normDate(str(c.adate)) ?? "", ck: Array.from({ length: 6 }, (_, i) => Array.isArray(c.ck) && !!c.ck[i]),
  }));
  const people: Record<string, string> = {};
  for (const [n, d] of Object.entries(rec(o.people))) if (n.trim()) people[n.trim().slice(0, 60)] = str(d, 30);
  return { projects, changes, people, errors };
}
