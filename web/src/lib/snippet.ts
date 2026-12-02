/** 取出關鍵字前後各約 40 字的片段（換行壓成空白）；找不到關鍵字就取開頭 */
export function snippet(text: string, q: string, radius = 40) {
  const flat = text.replace(/\s+/g, " ").trim();
  const i = flat.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return flat.slice(0, radius * 2);
  const start = Math.max(0, i - radius);
  const end = Math.min(flat.length, i + q.length + radius);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}

/** 把片段切成 [文字, 是否命中] 的段落，畫面上用 <mark> 標出命中處（不使用 innerHTML，避免注入） */
export function highlightParts(text: string, q: string): [string, boolean][] {
  if (!q) return [[text, false]];
  const out: [string, boolean][] = [];
  const lower = text.toLowerCase();
  const n = q.toLowerCase();
  let from = 0;
  for (let i = lower.indexOf(n); i >= 0; i = lower.indexOf(n, from)) {
    if (i > from) out.push([text.slice(from, i), false]);
    out.push([text.slice(i, i + n.length), true]);
    from = i + n.length;
  }
  if (from < text.length) out.push([text.slice(from), false]);
  return out;
}
