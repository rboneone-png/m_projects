import { addDays } from "@/lib/dates";

/** "2027-03" 格式；不合法回 null */
export const parseMonth = (s: string | null | undefined) => (s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null);

/** 月份加減（"2027-12" + 1 → "2028-01"） */
export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** 該月的月曆格子：每週從週日開始，每列 7 天；含前後月份補齊的日子（inMonth＝false） */
export function monthGrid(ym: string) {
  const first = `${ym}-01`;
  const offset = new Date(`${first}T00:00:00Z`).getUTCDay();
  const days = Number(addDays(`${shiftMonth(ym, 1)}-01`, -1).slice(8));
  const start = addDays(first, -offset);
  return Array.from({ length: Math.ceil((offset + days) / 7) }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, w * 7 + i);
      return { date, inMonth: date.startsWith(ym) };
    }),
  );
}
