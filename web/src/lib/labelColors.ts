// 標籤色盤（前後端共用）。class 寫成完整字串，Tailwind 才抓得到。
export const LABEL_COLORS = ["slate", "red", "orange", "amber", "green", "teal", "blue", "purple"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export const LABEL_STYLE: Record<LabelColor, string> = {
  slate: "bg-slate-100 text-slate-700",
  red: "bg-red-100 text-red-700",
  orange: "bg-orange-100 text-orange-800",
  amber: "bg-amber-100 text-amber-800",
  green: "bg-green-100 text-green-700",
  teal: "bg-teal-100 text-teal-700",
  blue: "bg-blue-100 text-blue-700",
  purple: "bg-purple-100 text-purple-700",
};
export const COLOR_NAME: Record<LabelColor, string> = { slate: "灰", red: "紅", orange: "橘", amber: "黃", green: "綠", teal: "青", blue: "藍", purple: "紫" };

export const labelStyle = (c: string) => LABEL_STYLE[c as LabelColor] ?? LABEL_STYLE.slate;
export type LabelInfo = { id: string; name: string; color: string };
