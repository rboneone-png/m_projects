import { addDays } from "@/lib/dates";

export const REPEATS = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];
export const REPEAT_LABEL: Record<Repeat, string> = { none: "不重複", daily: "每天", weekly: "每週", monthly: "每月" };
export const isRepeat = (v: unknown): v is Repeat => REPEATS.includes(v as Repeat);

/** "2027-01-31" 加 n 個月；那個月沒有該日就取月底（1/31 → 2/28） */
export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * 重複任務完成後，下一次的截止日：從 base（原本的截止日，沒有就用今天）往後數，
 * 取「晚於 base、且不早於今天」的第一個週期；太晚才完成時會跳過已經錯過的週期。
 */
export function nextDueDate(base: string, repeat: Exclude<Repeat, "none">, today: string): string {
  const at = (k: number) => (repeat === "monthly" ? addMonths(base, k) : addDays(base, k * (repeat === "weekly" ? 7 : 1)));
  let k = 1;
  while (at(k) < today && k < 10_000) k++;
  return at(k);
}
