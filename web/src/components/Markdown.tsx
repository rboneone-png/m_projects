"use client";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { mentionsToMarkdown } from "@/lib/mentions";

/**
 * 顯示 AI 回覆的 Markdown。
 * react-markdown 預設不渲染原始 HTML、會過濾 javascript: 等危險連結，AI 輸出無法注入腳本。
 *
 * 傳入 members 時，留言裡的 @提及會畫成標籤；名字用目前的成員名稱（不信任留言裡寫的名字）。
 */
const MENTION = "mention:";

export default function Markdown({ children, members }: { children: string; members?: { id: string; name: string }[] }) {
  const names = members && new Map(members.map((m) => [m.id, m.name]));
  return (
    <div className="prose prose-sm prose-slate max-w-none prose-headings:my-2 prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0 prose-table:my-2 prose-pre:my-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => (names && url.startsWith(MENTION) ? url : defaultUrlTransform(url))}
        components={{
          a: ({ href, children }) => {
            if (names && href?.startsWith(MENTION)) {
              const name = names.get(href.slice(MENTION.length));
              return (
                <span data-testid="mention" className={`rounded px-1 font-medium no-underline ${name ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
                  {name ? `@${name}` : children}
                </span>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {names ? mentionsToMarkdown(children) : children}
      </ReactMarkdown>
    </div>
  );
}
