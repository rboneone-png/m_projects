/** 2D CAD：放在 GitHub Pages 的獨立網頁，工具頁用 iframe 嵌入。網址可用環境變數 CAD2D_URL 改（需 https） */
const DEFAULT = "https://rboneone-png.github.io/2DCad/";
const raw = process.env.CAD2D_URL || DEFAULT;
export const CAD2D_URL = /^https:\/\/[^\s"'<>]+$/.test(raw) ? raw : DEFAULT;
export const CAD2D_ORIGIN = new URL(CAD2D_URL).origin;
