// 快速新增語法（純函式）：在新增任務的標題裡直接寫條件，例如「寫週報 !高 @小明 #前端 明天」。
// 只有「整個詞」剛好吻合才會被吃掉；對不上的詞（找不到的人、不存在的標籤）原樣留在標題裡，不會誤傷。
import { addDays } from "./dates";

export type QuickAddResult = { title: string; priority?: "high" | "medium" | "low"; assigneeId?: string; labelIds: string[]; dueDate?: string };

const PRIO: Record<string, "high" | "medium" | "low"> = { 高: "high", 中: "medium", 低: "low", high: "high", medium: "medium", low: "low" };
const WEEK = "日一二三四五六";

const weekdayOf = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay();
const valid = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const pad = (n: number) => String(n).padStart(2, "0");

/** 這個詞是日期嗎？是的話回傳 YYYY-MM-DD。today 是 YYYY-MM-DD（使用者時區的今天） */
export function parseDateWord(w: string, today: string): string | null {
  if (w === "今天") return today;
  if (w === "明天") return addDays(today, 1);
  if (w === "後天") return addDays(today, 2);
  let m = /^(下)?(?:週|周|星期)([一二三四五六日天])$/.exec(w);
  if (m) {
    const target = WEEK.indexOf(m[2] === "天" ? "日" : m[2]);
    const cur = weekdayOf(today);
    let diff = (target - cur + 7) % 7;
    if (diff === 0) diff = 7; // 「週五」在週五說的，指的是下一個週五
    // 「下週X」＝下一週（週一開始）的那天
    if (m[1]) diff = ((target + 6) % 7) - ((cur + 6) % 7) + 7;
    return addDays(today, diff);
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(w);
  if (m) return valid(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(w);
  if (m) {
    const year = +today.slice(0, 4);
    const md = (y: number) => (valid(y, +m![1], +m![2]) ? `${y}-${pad(+m![1])}-${pad(+m![2])}` : null);
    const thisYear = md(year);
    return thisYear && thisYear >= today ? thisYear : md(year + 1); // 已經過了就當作明年
  }
  return null;
}

export function parseQuickAdd(
  input: string,
  ctx: { members: { id: string; name: string }[]; labels: { id: string; name: string }[]; today: string; maxLabels?: number },
): QuickAddResult {
  const out: QuickAddResult = { title: input.trim(), labelIds: [] };
  const words = input.trim().split(/\s+/).filter(Boolean);
  const keep: string[] = [];
  for (const w of words) {
    if (w.startsWith("!") && out.priority === undefined && PRIO[w.slice(1).toLowerCase()]) {
      out.priority = PRIO[w.slice(1).toLowerCase()];
      continue;
    }
    if (w.startsWith("@") && w.length > 1 && out.assigneeId === undefined) {
      const key = w.slice(1).toLowerCase();
      const exact = ctx.members.filter((m) => m.name.toLowerCase() === key);
      const hits = exact.length ? exact : ctx.members.filter((m) => m.name.toLowerCase().startsWith(key));
      if (hits.length === 1) {
        out.assigneeId = hits[0].id;
        continue;
      }
    }
    if (w.startsWith("#") && w.length > 1) {
      const l = ctx.labels.find((x) => x.name.toLowerCase() === w.slice(1).toLowerCase());
      if (l && !out.labelIds.includes(l.id) && out.labelIds.length < (ctx.maxLabels ?? 5)) {
        out.labelIds.push(l.id);
        continue;
      }
    }
    if (out.dueDate === undefined) {
      const d = parseDateWord(w, ctx.today);
      if (d) {
        out.dueDate = d;
        continue;
      }
    }
    keep.push(w);
  }
  // 吃光了就不拆（整串都是條件的話，當作標題）
  if (keep.length === 0) return { title: input.trim(), labelIds: [] };
  out.title = keep.join(" ");
  return out;
}
