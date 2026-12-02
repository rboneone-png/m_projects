// 任務相依的純函式（前後端共用）
export const MAX_BLOCKERS = 10;

/** edges：任務 → 它的前置任務們。把 taskId 的前置任務設成 blockers 之後，會不會出現「繞成圈」（A 等 B、B 又等 A）？ */
export function wouldCycle(edges: Map<string, string[]>, taskId: string, blockers: string[]): boolean {
  const seen = new Set<string>();
  const stack = [...blockers];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(edges.get(id) ?? []));
  }
  return false;
}

/** 還有沒完成的前置任務 → 被擋住 */
export const isBlocked = (blockers: { status: string }[]) => blockers.some((b) => b.status !== "done");
