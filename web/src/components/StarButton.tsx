"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/** 專案星號：標記的專案在首頁排最前面（只有自己看得到） */
export default function StarButton({ projectId, initial, className = "" }: { projectId: string; initial: boolean; className?: string }) {
  const [starred, setStarred] = useState(initial);
  const router = useRouter();
  async function toggle() {
    const next = !starred;
    setStarred(next); // 先更新畫面，失敗再還原
    const r = await fetch(`/api/projects/${projectId}/star`, { method: next ? "PUT" : "DELETE" }).catch(() => null);
    if (!r?.ok) return setStarred(!next);
    router.refresh();
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={starred}
      aria-label={starred ? "取消星號" : "加上星號"}
      title={starred ? "取消星號" : "加上星號，首頁排最前面"}
      data-testid="star"
      className={`text-xl leading-none ${starred ? "text-amber-500" : "text-slate-300 hover:text-amber-400"} ${className}`}
    >
      {starred ? "★" : "☆"}
    </button>
  );
}
