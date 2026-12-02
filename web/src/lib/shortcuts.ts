// 鍵盤快速鍵（純函式，方便測試）。在輸入框、文字區、下拉選單、可編輯區塊裡打字時一律不觸發；按著 Ctrl／Alt／Meta 也不觸發。

export type ShortcutAction = "search" | "newTask" | "home" | "myTasks" | "help" | "close" | null;

export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: "/", label: "搜尋" },
  { keys: "n", label: "新增任務（在專案看板頁）" },
  { keys: "g 然後 h", label: "回首頁" },
  { keys: "g 然後 m", label: "我的任務" },
  { keys: "?", label: "顯示這份快速鍵說明" },
  { keys: "Esc", label: "關閉說明" },
];

export const isTypingTarget = (el: { tagName?: string; isContentEditable?: boolean } | null) =>
  !!el && (el.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes((el.tagName ?? "").toUpperCase()));

/** 回傳這次按鍵對應的動作；g 開頭的組合鍵需要傳入「上一個鍵是不是 g」 */
export function shortcutFor(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }, afterG: boolean, typing: boolean): ShortcutAction {
  if (e.key === "Escape") return "close";
  if (typing || e.ctrlKey || e.altKey || e.metaKey) return null;
  if (afterG) return e.key === "h" ? "home" : e.key === "m" ? "myTasks" : null;
  if (e.key === "/") return "search";
  if (e.key === "n") return "newTask";
  if (e.key === "?") return "help";
  return null;
}
