// 前後端共用的日期工具。截止日只存「日期」（UTC 午夜），避免時區造成前後一天的誤差。

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-01-15" → Date（UTC 午夜）；格式不對回 null */
export function parseDateOnly(s: string): Date | null {
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

/** Date / ISO 字串 → "2027-01-15" */
export const toDateOnly = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);

/** 使用者所在時區的今天 → "2027-01-15" */
export function todayLocal(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 截止日已過（今天到期不算逾期） */
export const isOverdue = (dueDate: string | null, status: string, today = todayLocal()) =>
  !!dueDate && status !== "done" && toDateOnly(dueDate) < today;

/** 逾期幾天（沒逾期＝0）：兩個 YYYY-MM-DD 相差的天數 */
export const overdueDays = (dueDate: string | null, status: string, today = todayLocal()) =>
  isOverdue(dueDate, status, today) ? Math.round((Date.parse(today) - Date.parse(toDateOnly(dueDate!))) / 86_400_000) : 0;

/** 指定時區的今天 → "2027-01-15"（伺服器端排程用；時區名稱不合法會丟錯） */
export const todayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** "2027-01-15" 加減天數 */
export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return toDateOnly(d);
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** 指定時區的星期（0＝週日）與小時（0～23） */
export function localWeekdayHour(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  return {
    weekday: WEEKDAYS.indexOf(parts.find((p) => p.type === "weekday")!.value),
    hour: Number(parts.find((p) => p.type === "hour")!.value),
  };
}
