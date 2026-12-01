/**
 * 留言中的 @提及。
 *
 * 儲存格式：`@[名字](mention:使用者ID)`，用 ID 而不是名字比對，同名或改名都不會出錯。
 * 編輯框裡只顯示 `@名字`；送出時用 encodeMentions 換成上面的格式，編輯舊留言時用 decodeMentions 換回來。
 * 這個檔案前後端共用。
 */
export type MentionMember = { id: string; name: string };

const TOKEN = /@\[([^\]\n]{1,100})\]\(mention:([A-Za-z0-9_-]{1,64})\)/g;

/** 名字放進 token 前去掉會破壞格式的字元 */
const safeName = (name: string) => name.replace(/[[\]()\n\r]/g, "").trim().slice(0, 100) || "使用者";

export const mentionToken = (m: MentionMember) => `@[${safeName(m.name)}](mention:${m.id})`;

/** 文字中提到的使用者 ID（去重） */
export function mentionIds(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[2]))];
}

/** token 換成純文字 `@名字`（通知摘要、給 AI 看的內容） */
export const mentionsToPlain = (text: string) => text.replace(TOKEN, (_, name: string) => `@${name}`);

/** token 換成 Markdown 連結 `[@名字](mention:ID)`，交給 Markdown 元件畫成標籤 */
export const mentionsToMarkdown = (text: string) => text.replace(TOKEN, (_, name: string, id: string) => `[@${name}](mention:${id})`);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 編輯框文字 → 儲存格式：把使用者從選單挑過的 `@名字` 換成 token。
 * 名字長的優先比對（避免「@王小明」被「@王小」吃掉）；@ 前後不能緊接英數字（「@Bob」不會吃掉「@Bobby」或 email 裡的「a@Bob.com」）。
 */
export function encodeMentions(text: string, picked: MentionMember[]): string {
  const byName = new Map<string, MentionMember>();
  for (const m of picked) byName.set(safeName(m.name), m);
  if (!byName.size) return text;
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![A-Za-z0-9_])@(${names.map(escapeRe).join("|")})(?![A-Za-z0-9_])`, "g");
  return text.replace(re, (_, name: string) => mentionToken(byName.get(name)!));
}

/** 儲存格式 → 編輯框文字，並回傳已提及的成員（讓再次送出時保留） */
export function decodeMentions(text: string): { text: string; picked: MentionMember[] } {
  const picked: MentionMember[] = [];
  for (const m of text.matchAll(TOKEN)) picked.push({ name: m[1], id: m[2] });
  return { text: mentionsToPlain(text), picked };
}

/** 游標前正在輸入的 @關鍵字；不在提及中回傳 null。前面是英數字（例如 email）不算 */
export function activeMentionQuery(beforeCaret: string): string | null {
  const m = /(?:^|[^A-Za-z0-9_])@([^\s@[\]()]{0,30})$/.exec(beforeCaret);
  return m ? m[1] : null;
}
