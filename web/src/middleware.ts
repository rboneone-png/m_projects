import { NextResponse, type NextRequest } from "next/server";

// 只檢查 cookie 是否存在來做頁面導向；真正的 session 驗證在伺服器端（getCurrentUser）。
const PUBLIC = ["/login", "/register", "/forgot", "/set-password", "/confirm-email"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has("session");
  const isPublic = PUBLIC.includes(pathname) || pathname.startsWith("/share/"); // 分享連結不用登入

  if (!hasSession && !isPublic) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

// API 自行回 401，不在這裡導向
export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
