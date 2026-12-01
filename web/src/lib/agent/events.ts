// 前後端共用：串流事件型別，以及把事件組成完整回覆文字的邏輯。
// 伺服器用它存進資料庫，前端用它顯示，兩邊結果一致。

/** 串流給前端的事件（NDJSON，一行一個） */
export type AgentEvent =
  | { type: "conversation"; id: string; title: string } // 串流第一個事件：本次對話
  | { type: "turn" } // 新一輪模型回覆開始
  | { type: "text"; text: string }
  | { type: "tool"; name: string } // AI 正在呼叫工具
  | { type: "proposal"; id: string; summary: string }
  | { type: "retry" } // 本輪中斷重試，丟掉本輪已收到的文字
  | { type: "error"; error: string }
  | { type: "done" };

export type ReplyState = { text: string; turnStart: number; newTurn: boolean };
export const emptyReply = (): ReplyState => ({ text: "", turnStart: 0, newTurn: false });

/** 純函式：依事件更新回覆文字 */
export function reduceReply(s: ReplyState, e: AgentEvent): ReplyState {
  switch (e.type) {
    case "turn":
      return { ...s, turnStart: s.text.length, newTurn: true };
    case "text":
      // 多輪回覆（工具呼叫前後）之間空一行
      return { ...s, text: s.text + (s.newTurn && s.text.trim() ? "\n\n" : "") + e.text, newTurn: false };
    case "retry":
      return { ...s, text: s.text.slice(0, s.turnStart) };
    default:
      return s;
  }
}

export const MAX_MESSAGE_LENGTH = 4000;
