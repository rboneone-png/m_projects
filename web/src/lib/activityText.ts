// 活動紀錄轉成一句話（任務詳情與專案動態共用、純函式）
import { REPEAT_LABEL } from "./recurrence";

export type ActivityLike = { field: string; from: string | null; to: string | null };

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIORITY: Record<string, string> = { low: "低", medium: "中", high: "高" };

/** 活動紀錄轉成一句話 */
export function describeActivity(a: ActivityLike) {
  const q = (v: string | null) => `「${v ?? ""}」`;
  switch (a.field) {
    case "created":
      return a.from === "repeat" ? "完成上一次後自動建立了這個重複任務" : a.from === "import" ? "從 CSV 匯入了這個任務" : "建立了任務";
    case "repeat":
      return `把重複設定從「${REPEAT_LABEL[(a.from ?? "none") as keyof typeof REPEAT_LABEL] ?? a.from}」改成「${REPEAT_LABEL[(a.to ?? "none") as keyof typeof REPEAT_LABEL] ?? a.to}」`;
    case "title":
      return `把標題從${q(a.from)}改成${q(a.to)}`;
    case "description":
      return "修改了描述";
    case "status":
      return `把狀態從 ${STATUS[a.from ?? ""] ?? a.from} 改成 ${STATUS[a.to ?? ""] ?? a.to}`;
    case "priority":
      return `把優先級從 ${PRIORITY[a.from ?? ""] ?? a.from} 改成 ${PRIORITY[a.to ?? ""] ?? a.to}`;
    case "assignee":
      return a.to ? (a.from ? `把負責人從 ${a.from} 改成 ${a.to}` : `指派給 ${a.to}`) : `取消指派 ${a.from ?? ""}`;
    case "checklist":
      return a.to ?? "修改了檢查清單";
    case "estimate":
      return a.to ? (a.from ? `把預估工時從 ${a.from} 小時改成 ${a.to} 小時` : `設定預估工時為 ${a.to} 小時`) : "移除了預估工時";
    case "actual":
      return a.to ? (a.from ? `把實際工時從 ${a.from} 小時改成 ${a.to} 小時` : `記錄實際工時 ${a.to} 小時`) : "移除了實際工時";
    case "labels":
      return a.to ? `把標籤設為 ${a.to}` : `移除了所有標籤（原本：${a.from}）`;
    case "blockers":
      return a.to ? `把前置任務設為 ${a.to}` : `移除了所有前置任務（原本：${a.from}）`;
    case "attachment":
      return a.to ?? "修改了附件";
    case "dueDate":
      return a.to ? (a.from ? `把截止日從 ${a.from} 改成 ${a.to}` : `設定截止日為 ${a.to}`) : "移除了截止日";
    default:
      return `修改了 ${a.field}`;
  }
}
