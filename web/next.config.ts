import type { NextConfig } from "next";
import { MEC_SIM_ORIGIN } from "./src/lib/mecSim";
import { CAD2D_ORIGIN } from "./src/lib/cad2d";

// 頁面的內容安全政策（CSP）：只准載入自己網站的資源；不准被別的網站嵌入；不准 <object>／改 base。
// Next 與內建工具頁（O 型環、彈簧計算器）有行內 script／style，所以 script-src、style-src 需要 'unsafe-inline'；工具頁用 Google Fonts 字型。
const buildCsp = (allowEval: boolean) => [
  "default-src 'self'",
  // 'wasm-unsafe-eval'：允許編譯 WebAssembly；'unsafe-eval' 只開給 /spring 與 /assembly（OpenCascade 3D 函式庫用 new Function），其餘頁面不開
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" + (allowEval || process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self'",
  `frame-src ${[...new Set(["'self'", MEC_SIM_ORIGIN, CAD2D_ORIGIN])].join(" ")}`, // 工具頁嵌入的外部網頁（應力應變模擬、2D CAD）
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");
const CSP = buildCsp(false);
const CSP_SPRING = buildCsp(true);

const COMMON = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=15552000" }, // 只有 https 連線時瀏覽器才會採用
];

const nextConfig: NextConfig = {
  // 產生精簡的獨立伺服器（.next/standalone），Docker 映像只需要這些檔案
  output: "standalone",
  async headers() {
    return [
      { source: "/:path*", headers: COMMON },
      // API 回應（含附件下載，自己帶更嚴格的 CSP）不加頁面 CSP
      { source: "/spring/:path*", headers: [{ key: "Content-Security-Policy", value: CSP_SPRING }] },
      { source: "/assembly/:path*", headers: [{ key: "Content-Security-Policy", value: CSP_SPRING }] }, // 3D 零件組裝同樣用 OpenCascade
      { source: "/((?!api/|spring/|assembly/).*)", headers: [{ key: "Content-Security-Policy", value: CSP }] },
    ];
  },
};

export default nextConfig;
