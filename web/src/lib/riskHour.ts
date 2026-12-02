/** RISK_HOUR 環境變數：off 關閉；0～23 的整數＝幾點之後檢查；沒設或不合法＝9 點。回傳 null 表示關閉。 */
export function parseRiskHour(v: string | undefined): number | null {
  const s = (v ?? "").trim().toLowerCase();
  if (s === "off") return null;
  const n = Number(s);
  return s !== "" && Number.isInteger(n) && n >= 0 && n <= 23 ? n : 9;
}
