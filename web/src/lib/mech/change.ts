// 變更申請的規則（純函式）
import { CHANGE_CHECKS } from "./defaults";

export const CHANGE_STATUSES = ["待核准", "已核准", "退回"] as const;
/** 時程超過幾天、成本超過多少元或需修模，要由主管／業務核准 */
export const CHANGE_DAYS = 5; // 預設門檻（可在設定頁調整）
export const CHANGE_COST = 10000;

export const changeLevel = (c: { days: number; cost: number; remold: string }, limits = { days: CHANGE_DAYS, cost: CHANGE_COST }) =>
  c.days > limits.days || c.cost > limits.cost || c.remold === "是" ? "主管/業務核准" : "PM 核准";

export function parseCk(json: string): boolean[] {
  try {
    const v = JSON.parse(json);
    return CHANGE_CHECKS.map((_, i) => Array.isArray(v) && v[i] === true);
  } catch {
    return CHANGE_CHECKS.map(() => false);
  }
}

/** 必要確認項目完成進度，例如 "3/5" */
export function changeProgress(ck: boolean[]) {
  const need = CHANGE_CHECKS.filter((t) => t.req).length;
  return `${CHANGE_CHECKS.filter((t, i) => t.req && ck[i]).length}/${need}`;
}
