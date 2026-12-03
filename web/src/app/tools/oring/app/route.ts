import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ORING_HTML } from "@/lib/tools/oringHtml";

export const dynamic = "force-dynamic";

/** O 型環設計工具本體（單一 HTML 檔）：平台的登入使用者才能開啟 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentUser())) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", "/tools/oring");
    return NextResponse.redirect(url);
  }
  return new NextResponse(ORING_HTML, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      // 只允許平台自己的頁面內嵌
      "x-frame-options": "SAMEORIGIN",
    },
  });
}
