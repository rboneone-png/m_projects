"use client";
import { useEffect, useState } from "react";

/**
 * 以使用者所在時區顯示時間。伺服器不知道使用者時區，
 * 所以先輸出固定格式（UTC），載入後再換成當地時間，避免 hydration 不一致。
 */
export default function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(() => iso.slice(0, 16).replace("T", " ") + " UTC");
  useEffect(() => {
    setText(
      new Date(iso).toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }),
    );
  }, [iso]);
  return (
    <time dateTime={iso} className="text-xs text-slate-400">
      {text}
    </time>
  );
}
