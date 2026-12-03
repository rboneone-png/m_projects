// 排程與關連（純函式，前後端共用）：日期都是 YYYY-MM-DD 字串

const DAY = 86_400_000;
export const toNum = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : NaN;
};
export const isDate = (s: string) => !Number.isNaN(toNum(s));
export const diffDays = (a: string, b: string) => toNum(b) - toNum(a);
export function addDays(d: string, n: number) {
  const x = new Date((toNum(d) + n) * DAY);
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
}

export type PlanTask = { id: string; s: string; e: string; pre: string[] };

/** from 能不能走到 to（沿「後續」方向）；用來防止前置關連形成循環 */
export function reaches(tasks: { id: string; pre: string[] }[], from: string, to: string) {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === to) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const t of tasks) if (t.pre.includes(x)) stack.push(t.id);
  }
  return false;
}

/** 有循環就回傳循環中的某個項目 id，沒有回 null */
export function findCycle(tasks: { id: string; pre: string[] }[]): string | null {
  for (const t of tasks) for (const p of t.pre) if (reaches(tasks, t.id, p)) return t.id;
  return null;
}

/** 前置項目延後時，後面的項目自動順延（保持原本天數）。回傳被移動的數量；直接修改傳入的陣列 */
export function cascade<T extends PlanTask>(tasks: T[], fromId: string): number {
  const queue = [fromId];
  const guard = new Set<string>();
  let moved = 0;
  while (queue.length) {
    const id = queue.shift();
    const cur = tasks.find((t) => t.id === id);
    if (!cur || !cur.e) continue;
    for (const t of tasks) {
      if (!t.pre.includes(cur.id) || !t.s) continue;
      const need = addDays(cur.e, 1);
      if (t.s < need) {
        const len = t.e && t.e >= t.s ? diffDays(t.s, t.e) : 0;
        t.s = need;
        t.e = addDays(need, len);
        moved++;
        const key = t.id + t.s;
        if (!guard.has(key)) {
          guard.add(key);
          queue.push(t.id);
        }
      }
    }
  }
  return moved;
}

export type StagePlan = Record<string, { s: string; e: string }>;
/** 關卡 i 的前置：設定了就用設定，否則是前一個有項目的關卡 */
export const effectivePre = (pre: string, i: number, applicable: number[]) => {
  const set = pre.split(",").map(Number).filter((n) => Number.isInteger(n) && n !== i && applicable.includes(n));
  if (pre.trim()) return set;
  const prev = applicable.filter((n) => n < i).pop();
  return prev === undefined ? [] : [prev];
};

/** 把關卡計畫當成工作項目做順延（id＝關卡 idx） */
export function cascadeStages(plan: StagePlan, preOf: (i: number) => number[], applicable: number[], fromIdx: number) {
  const tasks: PlanTask[] = applicable.map((i) => ({ id: String(i), s: plan[i]?.s ?? "", e: plan[i]?.e ?? "", pre: preOf(i).map(String) }));
  const moved = cascade(tasks, String(fromIdx));
  for (const t of tasks) if (t.s || t.e) plan[t.id] = { s: t.s, e: t.e };
  return moved;
}

/** 依各關卡預設天數與前置關係，從起始日排出整個計畫 */
export function autoPlan(applicable: number[], days: (i: number) => number, preOf: (i: number) => number[], start: string): StagePlan {
  const plan: StagePlan = {};
  for (const i of applicable) {
    const pre = preOf(i).map((a) => plan[a]).filter((x) => x?.e);
    const s0 = pre.length ? addDays(pre.reduce((m, x) => (x.e > m ? x.e : m), pre[0].e), 1) : start;
    plan[i] = { s: s0, e: addDays(s0, Math.max((days(i) || 14) - 1, 0)) };
  }
  return plan;
}
