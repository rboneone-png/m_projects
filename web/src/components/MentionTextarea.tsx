"use client";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { activeMentionQuery, type MentionMember } from "@/lib/mentions";

export type Draft = { text: string; picked: MentionMember[] };
export const emptyDraft: Draft = { text: "", picked: [] };

/**
 * 可以 @提及成員的留言框：輸入 @ 會列出成員，↑↓ 選擇、Enter/Tab 確定、Esc 關閉。
 * 框內只顯示「@名字」，挑過的成員記在 draft.picked，送出前用 encodeMentions 轉成儲存格式。
 */
export default function MentionTextarea({
  value,
  onChange,
  members,
  onKeyDown,
  ...rest
}: {
  value: Draft;
  onChange: (d: Draft) => void;
  members: MentionMember[];
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  "aria-label": string;
  maxLength?: number;
  rows?: number;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // 選完成員後要放回的游標位置：在 React 更新文字後立刻同步設定（用 requestAnimationFrame 會晚一步，快速輸入時游標會跳回去）
  const pendingCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [value.text]);

  const q = query?.toLowerCase() ?? "";
  const options = query === null ? [] : members.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 8);
  const open = options.length > 0;

  const update = (text: string, caret: number) => {
    onChange({ ...value, text });
    setQuery(activeMentionQuery(text.slice(0, caret)));
    setActive(0);
  };

  const pick = (m: MentionMember) => {
    const el = ref.current;
    const caret = el?.selectionStart ?? value.text.length;
    const before = value.text.slice(0, caret).replace(/@[^\s@[\]()]*$/, `@${m.name} `);
    const text = before + value.text.slice(caret);
    pendingCaret.current = before.length;
    onChange({ text, picked: [...value.picked.filter((p) => p.id !== m.id), m] });
    setQuery(null);
    el?.focus();
  };

  const keyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && !e.nativeEvent.isComposing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setActive((i) => (i + d + options.length) % options.length);
        return;
      }
      if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || e.key === "Tab") {
        e.preventDefault();
        pick(options[Math.min(active, options.length - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setQuery(null);
        return;
      }
    }
    onKeyDown?.(e);
  };

  return (
    <div className="relative">
      <textarea
        {...rest}
        ref={ref}
        value={value.text}
        onChange={(e) => update(e.target.value, e.target.selectionStart)}
        onKeyDown={keyDown}
        onBlur={() => setQuery(null)}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        className="w-full rounded border px-3 py-2 text-sm"
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="提及成員" className="absolute left-0 top-full z-10 mt-1 w-56 overflow-hidden rounded border bg-white text-sm shadow-lg">
          {options.map((m, i) => (
            <li
              key={m.id}
              role="option"
              aria-selected={i === active}
              // 用 mousedown 搶在 textarea blur 之前
              onMouseDown={(e) => {
                e.preventDefault();
                pick(m);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-slate-100" : ""}`}
            >
              @{m.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
