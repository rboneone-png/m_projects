// 週報與每日風險提醒用的模型。預設 Sonnet 5.5（價格約 Opus 5.5 的一半）；要換模型設定環境變數 AI_MODEL
export const MODEL = process.env.AI_MODEL || "claude-sonnet-5-5";
