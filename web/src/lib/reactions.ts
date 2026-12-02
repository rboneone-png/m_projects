// 留言表情回應（純函式，前後端共用）
export const EMOJIS = ["👍", "❤️", "🎉", "👀", "✅"] as const;
export type Emoji = (typeof EMOJIS)[number];
export const isEmoji = (v: unknown): v is Emoji => EMOJIS.includes(v as Emoji);

export type ReactionRow = { emoji: string; userId: string; name: string };
export type ReactionSummary = { emoji: string; count: number; mine: boolean; names: string[] };

/** 把一則留言的回應整理成「每個表情幾個人、我有沒有按、誰按的」，順序依 EMOJIS 固定 */
export function summarizeReactions(rows: ReactionRow[], me: string): ReactionSummary[] {
  return EMOJIS.map((emoji) => {
    const mine = rows.filter((r) => r.emoji === emoji);
    return { emoji, count: mine.length, mine: mine.some((r) => r.userId === me), names: mine.map((r) => r.name) };
  }).filter((s) => s.count > 0);
}
