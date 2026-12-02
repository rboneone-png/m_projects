"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isTypingTarget, shortcutFor, SHORTCUTS } from "@/lib/shortcuts";

/** 全站鍵盤快速鍵與說明視窗（按 ? 開啟） */
export default function Shortcuts() {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const afterG = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutFor(e, afterG.current, isTypingTarget(e.target as HTMLElement | null));
      if (e.key === "g" && !afterG.current && !isTypingTarget(e.target as HTMLElement | null) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        afterG.current = true;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => (afterG.current = false), 1500);
        return;
      }
      afterG.current = false;
      if (!action) return;
      if (action === "close") return setHelp(false);
      e.preventDefault();
      if (action === "search") router.push("/search");
      else if (action === "home") router.push("/");
      else if (action === "myTasks") router.push("/my-tasks");
      else if (action === "help") setHelp((v) => !v);
      else if (action === "newTask") document.querySelector<HTMLInputElement>('input[placeholder^="新增任務"]')?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  useEffect(() => {
    if (help) closeBtn.current?.focus();
  }, [help]);

  if (!help) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setHelp(false)}>
      <div role="dialog" aria-modal="true" aria-label="鍵盤快速鍵" className="w-full max-w-sm space-y-3 rounded-lg bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">鍵盤快速鍵</h2>
        <dl className="space-y-1 text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex justify-between gap-3">
              <dt><kbd className="rounded border bg-slate-50 px-1.5 font-mono text-xs">{s.keys}</kbd></dt>
              <dd className="text-slate-600">{s.label}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-slate-400">在輸入框裡打字時不會觸發。</p>
        <button ref={closeBtn} onClick={() => setHelp(false)} className="rounded border px-3 py-1 text-sm hover:bg-slate-50">關閉</button>
      </div>
    </div>
  );
}
