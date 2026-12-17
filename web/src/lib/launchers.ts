/**
 * 「本機啟動」工具：點一下就在使用者自己的 Windows 電腦上執行一個程式（例如 .bat）。
 * 瀏覽器不能直接開本機程式，所以做法是：使用者下載一次 .reg 設定檔，在自己電腦註冊一個自訂網址協定（只寫入目前使用者，不需系統管理員）；
 * 之後網頁上的「啟動」連結（如 mprojects-3d:run）就會被 Windows 轉給那個固定的程式。
 * 程式路徑只存在這裡（伺服器端設定），協定指令也是寫死的，網址帶什麼參數都不會被執行。
 */
export type Launcher = { id: string; name: string; desc: string; scheme: string; path: string };

// 路徑只允許一般的 Windows 路徑字元；不准有引號、% 、& 等會讓 cmd 解讀成別的指令的字元
const SAFE_PATH = /^[A-Za-z]:\\[^"%&|<>^\r\n]+\.(bat|cmd|exe|html?)$/i;

export const LAUNCHERS: Launcher[] = [
  {
    id: "3d",
    name: "產品3D繪圖",
    desc: "在這台電腦上啟動「產品3D繪圖網頁」（執行 產品3D繪圖啟動.bat）",
    scheme: "mprojects-3d",
    path: process.env.TOOL_3D_PATH || "D:\\AI_Claude\\產品3D繪圖網頁\\產品3D繪圖啟動.bat",
  },
  {
    id: "doc-compare",
    name: "文件比較工具",
    desc: "在這台電腦上用預設瀏覽器開啟「文件比較工具.html」",
    scheme: "mprojects-doccompare",
    path: process.env.TOOL_DOC_COMPARE_PATH || "D:\\AI_Claude\\文件比較工具.html",
  },
  {
    id: "mechsim",
    name: "MechSim Studio",
    desc: "在這台電腦上啟動 MechSim Studio 桌面軟體（MechSimStudio_Protected.exe）",
    scheme: "mprojects-mechsim",
    path: process.env.TOOL_MECHSIM_PATH || "D:\\MechSimStudio\\MechSimStudio_Protected.exe",
  },
];

export function findLauncher(id: string) {
  return LAUNCHERS.find((l) => l.id === id) ?? null;
}

const regStr = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

/** 產生 .reg 設定檔內容（UTF-16 LE + BOM + CRLF，才能正確放中文路徑）。路徑不安全時丟錯 */
export function launcherReg(l: Launcher): Buffer {
  if (!SAFE_PATH.test(l.path)) throw new Error("程式路徑不合法");
  const dir = l.path.slice(0, l.path.lastIndexOf("\\"));
  const cmd = `cmd.exe /c start "" /D "${dir}" "${l.path}"`;
  const key = `HKEY_CURRENT_USER\\Software\\Classes\\${l.scheme}`;
  const text = [
    "Windows Registry Editor Version 5.00",
    "",
    `[${key}]`,
    `@="URL:${regStr(`M Projects ${l.name}`)}"`,
    `"URL Protocol"=""`,
    "",
    `[${key}\\shell\\open\\command]`,
    `@="${regStr(cmd)}"`,
    "",
  ].join("\r\n");
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
}
