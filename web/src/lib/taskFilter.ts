// 看板篩選（前後端共用、純函式）。條件放在網址參數，重新整理或分享連結都會保留。
import { addDays, isOverdue, todayLocal } from "./dates";

export type TaskFilter = {
  q: string; // 標題關鍵字（不分大小寫）
  who: string; // "" 全部 | "me" 我負責的 | "none" 未指派 | 使用者 ID
  prio: string; // "" | high | medium | low
  due: string; // "" | overdue 已逾期 | today 今天到期 | week 7 天內到期 | none 沒有截止日
  label: string; // "" 全部 | 標籤 ID
};

export type FilterableTask = { title: string; status: string; priority: string; assigneeId: string | null; dueDate: string | null; labelIds?: string[] };

const PRIOS = ["high", "medium", "low"];
const DUES = ["overdue", "today", "week", "none"];

/** 網址參數 → 篩選條件；不認得的值當作沒設定 */
export function parseFilter(params: URLSearchParams): TaskFilter {
  const get = (k: string) => params.get(k)?.trim() ?? "";
  return {
    q: get("q").slice(0, 100),
    who: get("who").slice(0, 64),
    prio: PRIOS.includes(get("prio")) ? get("prio") : "",
    due: DUES.includes(get("due")) ? get("due") : "",
    label: get("label").slice(0, 64),
  };
}

/** 篩選條件 → 網址參數（只放有設定的） */
export function filterToParams(f: TaskFilter) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p;
}

export const isFilterActive = (f: TaskFilter) => !!(f.q || f.who || f.prio || f.due || f.label);

export function matchTask(t: FilterableTask, f: TaskFilter, currentUserId: string, today = todayLocal()) {
  if (f.q && !t.title.toLowerCase().includes(f.q.toLowerCase())) return false;
  if (f.who === "me" && t.assigneeId !== currentUserId) return false;
  if (f.who === "none" && t.assigneeId) return false;
  if (f.who && f.who !== "me" && f.who !== "none" && t.assigneeId !== f.who) return false;
  if (f.prio && t.priority !== f.prio) return false;
  if (f.due === "overdue" && !isOverdue(t.dueDate, t.status, today)) return false;
  if (f.due === "today" && (t.dueDate !== today || t.status === "done")) return false;
  // 7 天內到期：今天～6 天後，未完成（已逾期的不算，另有「已逾期」可選）
  if (f.due === "week" && (!t.dueDate || t.status === "done" || t.dueDate < today || t.dueDate > addDays(today, 6))) return false;
  if (f.due === "none" && t.dueDate) return false;
  if (f.label && !(t.labelIds ?? []).includes(f.label)) return false;
  return true;
}

/** 看板排序：manual＝手動順序（預設，可拖曳與 ▲▼）；due＝截止日由近到遠（沒有截止日的在最後）；priority＝高到低。其餘維持手動順序（穩定排序） */
export const SORTS = ["manual", "due", "priority"] as const;
export type Sort = (typeof SORTS)[number];
export const parseSort = (v: string | null): Sort => (SORTS as readonly string[]).includes(v ?? "") ? (v as Sort) : "manual";

export function sortTasks<T extends { dueDate: string | null; priority: string }>(tasks: T[], sort: Sort): T[] {
  if (sort === "manual") return tasks;
  const rank = (p: string) => PRIOS.indexOf(p);
  const cmp =
    sort === "due"
      ? (a: T, b: T) => (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99")
      : (a: T, b: T) => rank(a.priority) - rank(b.priority);
  return tasks.map((t, i) => ({ t, i })).sort((a, b) => cmp(a.t, b.t) || a.i - b.i).map((x) => x.t);
}
