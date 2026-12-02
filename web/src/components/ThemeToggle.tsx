"use client";
import { useEffect, useState } from "react";

type Mode = "auto" | "light" | "dark";
const NEXT: Record<Mode, Mode> = { auto: "light", light: "dark", dark: "auto" };
const LABEL: Record<Mode, string> = { auto: "跟隨系統", light: "淺色", dark: "深色" };
const ICON: Record<Mode, string> = { auto: "🌓", light: "☀️", dark: "🌙" };

/** 切換淺色／深色／跟隨系統。選擇存在這台瀏覽器（localStorage），套用在 <html data-theme>。 */
export default function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("auto");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") setMode(saved);
    } catch {
      // 無痕模式等情況讀不到，就維持跟隨系統
    }
  }, []);

  const change = () => {
    const next = NEXT[mode];
    setMode(next);
    const root = document.documentElement;
    if (next === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", next);
    try {
      if (next === "auto") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {
      // 存不了也沒關係，只是下次要重選
    }
  };

  return (
    <button onClick={change} aria-label={`外觀：${LABEL[mode]}（點一下切換）`} title={`外觀：${LABEL[mode]}`} className="text-sm hover:opacity-70">
      <span aria-hidden>{ICON[mode]}</span>
    </button>
  );
}
