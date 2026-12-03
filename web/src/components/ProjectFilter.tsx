"use client";
import { useState } from "react";

/** 專案多的時候，輸入文字即時篩選首頁的專案卡片（直接切換卡片的 hidden，不重新載入） */
export default function ProjectFilter() {
  const [q, setQ] = useState("");
  const apply = (value: string) => {
    setQ(value);
    const needle = value.trim().toLowerCase();
    document.querySelectorAll<HTMLElement>('[data-testid="project-card"]').forEach((el) => {
      el.hidden = !!needle && !(el.dataset.name ?? "").includes(needle);
    });
  };
  return <input type="search" aria-label="篩選專案" placeholder="🔍 篩選專案名稱" value={q} onChange={(e) => apply(e.target.value)} className="w-full rounded border bg-white px-3 py-2 text-sm" />;
}
