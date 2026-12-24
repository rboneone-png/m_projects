import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ORING_HTML } from "@/lib/tools/oringHtml";

export const dynamic = "force-dynamic";

/**
 * 工具的宿主設定（window.ORING_HOST）：存檔改存平台（依專案共享），
 * PDF 元件從本站載入（頁面 CSP 只准載入本站的 script，也不需要連外）
 */
const HOST_CONFIG = {
  designsApi: "/api/tools/oring/designs",
  pdfLibs: {
    html2canvas: "/vendor/pdf/html2canvas-1.4.1.min.js",
    jspdf: "/vendor/pdf/jspdf-2.5.1.umd.min.js",
  },
};
const HOST_SCRIPT = `<script>window.ORING_HOST=${JSON.stringify(HOST_CONFIG).replace(/</g, "\\u003c")};</script>`;
const PAGE = ORING_HTML.replace("<head>", `<head>${HOST_SCRIPT}`);

/** O 型環設計工具本體（單一 HTML 檔）：平台的登入使用者才能開啟 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentUser())) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", "/tools/oring");
    return NextResponse.redirect(url);
  }
  return new NextResponse(PAGE, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      // 只允許平台自己的頁面內嵌
      "x-frame-options": "SAMEORIGIN",
    },
  });
}
