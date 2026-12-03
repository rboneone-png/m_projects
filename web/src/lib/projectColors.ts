/** 專案顏色標記：key → 圓點與卡片左邊線的色碼 */
export const PROJECT_COLORS: Record<string, { label: string; hex: string }> = {
  red: { label: "紅", hex: "#ef4444" },
  orange: { label: "橘", hex: "#f97316" },
  yellow: { label: "黃", hex: "#eab308" },
  green: { label: "綠", hex: "#22c55e" },
  blue: { label: "藍", hex: "#3b82f6" },
  purple: { label: "紫", hex: "#a855f7" },
  pink: { label: "粉", hex: "#ec4899" },
  gray: { label: "灰", hex: "#64748b" },
};
export const COLOR_KEYS = Object.keys(PROJECT_COLORS) as [string, ...string[]];
export const colorHex = (key: string | null | undefined) => (key && PROJECT_COLORS[key] ? PROJECT_COLORS[key].hex : null);
