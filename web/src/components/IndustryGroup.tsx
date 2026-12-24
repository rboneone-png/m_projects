"use client";
import { useEffect, useRef, type ReactNode } from "react";

const KEY = "home-open-groups";
const read = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** 首頁的產業群組：預設收合；使用者手動展開／收合後，下次回來記得（存在這個瀏覽器） */
export default function IndustryGroup({ groupKey, label, count, children }: { groupKey: string; label: string; count: number; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && read().includes(groupKey)) ref.current.open = true;
  }, [groupKey]);
  const remember = () => {
    // 點擊後 open 才會更新；只記使用者手動操作（篩選自動展開不會經過這裡）
    setTimeout(() => {
      const open = ref.current?.open;
      try {
        const set = new Set(read());
        if (open) set.add(groupKey);
        else set.delete(groupKey);
        localStorage.setItem(KEY, JSON.stringify([...set]));
      } catch {
        /* 無痕模式等情況存不了就算了 */
      }
    }, 0);
  };
  return (
    <details ref={ref} className="group rounded-lg border bg-slate-50/50" data-testid="industry-group" data-industry={label}>
      <summary onClick={remember} className="flex cursor-pointer select-none items-center justify-between px-3 py-2 font-semibold">
        <span>🏭 {label}</span>
        <span className="rounded bg-slate-200 px-2 text-xs font-normal text-slate-600">{count} 個專案</span>
      </summary>
      <ul className="space-y-2 p-2 pt-0">{children}</ul>
    </details>
  );
}
