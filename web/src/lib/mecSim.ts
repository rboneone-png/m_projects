/** 應力應變模擬（MecSim）：放在 GitHub Pages 的獨立網頁，工具頁用 iframe 嵌入。網址可用環境變數 MEC_SIM_URL 改（需 https） */
const DEFAULT = "https://rboneone-png.github.io/Mec_simulation/";
const raw = process.env.MEC_SIM_URL || DEFAULT;
export const MEC_SIM_URL = /^https:\/\/[^\s"'<>]+$/.test(raw) ? raw : DEFAULT;
export const MEC_SIM_ORIGIN = new URL(MEC_SIM_URL).origin;
