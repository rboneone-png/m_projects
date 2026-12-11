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
    // 產業群組：篩選時只留有符合的群組並展開；清空後回到預設（收合）
    document.querySelectorAll<HTMLDetailsElement>('[data-testid="industry-group"]').forEach((g) => {
      const hit = g.querySelectorAll('[data-testid="project-card"]:not([hidden])').length;
      g.hidden = !!needle && hit === 0;
      g.open = !!needle && hit > 0;
    });
  };
  return <input type="search" aria-label="篩選專案" placeholder="🔍 篩選專案名稱" value={q} onChange={(e) => apply(e.target.value)} className="w-full rounded border bg-white px-3 py-2 text-sm" />;
}
