import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { appUrl } from "@/lib/mail";
import { authorizationUrl, encodeState, googleConfig, newOAuthState, OAUTH_COOKIE, safeNext } from "@/lib/google";

/**
 * 開始 Google 登入：GET /api/auth/google?next=/projects/x
 * 連結既有帳號（需已登入）：GET /api/auth/google?mode=link
 */
export async function GET(req: Request) {
  const cfg = googleConfig();
  if (!cfg) return NextResponse.redirect(appUrl("/login?error=google_not_configured"));

  const params = new URL(req.url).searchParams;
  const mode = params.get("mode") === "link" ? "link" : "login";
  let userId: string | undefined;
  if (mode === "link") {
    const user = await getCurrentUser();
    if (!user) return NextResponse.redirect(appUrl("/login?next=/settings"));
    userId = user.id;
  }

  const s = newOAuthState(mode, mode === "link" ? "/settings" : safeNext(params.get("next")), userId);
  (await cookies()).set(OAUTH_COOKIE, encodeState(s), {
    httpOnly: true,
    sameSite: "lax", // Google 導回來是頂層 GET，lax 仍會帶上這個 cookie
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 600, // 10 分鐘內要完成登入
  });
  return NextResponse.redirect(authorizationUrl(cfg, s));
}
