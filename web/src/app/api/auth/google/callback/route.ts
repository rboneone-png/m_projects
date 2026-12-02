import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { createSession, getCurrentUser } from "@/lib/auth";
import { appUrl } from "@/lib/mail";
import { notifyGoogleLinked } from "@/lib/emailTokens";
import { isRegistrationOpen } from "@/lib/registration";
import { decodeState, exchangeCode, GoogleError, googleConfig, OAUTH_COOKIE, type OAuthState } from "@/lib/google";

const sameString = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Google 導回來的網址：/api/auth/google/callback?code=...&state=... */
export async function GET(req: Request) {
  const jar = await cookies();
  const s = decodeState(jar.get(OAUTH_COOKIE)?.value);
  jar.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" }); // 一次性

  const fail = (code: string) =>
    NextResponse.redirect(appUrl(s?.mode === "link" ? `/settings?google=${code}` : `/login?error=google_${code}`));

  const cfg = googleConfig();
  if (!cfg) return fail("not_configured");

  const params = new URL(req.url).searchParams;
  if (params.get("error")) return fail("cancelled"); // 使用者在 Google 頁面取消
  const code = params.get("code");
  const state = params.get("state");
  // state 必須和發起登入時存在 cookie 的相同，否則可能是 CSRF（被誘導登入別人的帳號）
  if (!s || !code || !state || !sameString(state, s.state)) return fail("failed");

  let profile;
  try {
    profile = await exchangeCode(cfg, code, s);
  } catch (e) {
    if (e instanceof GoogleError) return fail(e.code);
    console.error("[google] 登入失敗", e);
    return fail("failed");
  }

  const linked = await db.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider: "google", providerAccountId: profile.sub } },
  });

  return s.mode === "link" ? link(s, profile, linked, fail) : login(s, profile, linked, fail);
}

type Profile = Awaited<ReturnType<typeof exchangeCode>>;
type Linked = { userId: string } | null;
type Fail = (code: string) => NextResponse;

/** 已登入的使用者把 Google 帳號連結到自己 */
async function link(s: OAuthState, profile: Profile, linked: Linked, fail: Fail) {
  const user = await getCurrentUser();
  // 必須是發起連結的同一個帳號（防止中途換了登入身分）
  if (!user || user.id !== s.userId) return fail("failed");
  if (linked && linked.userId !== user.id) return fail("linked_elsewhere");
  if (!linked) {
    try {
      await db.oAuthAccount.create({
        data: { provider: "google", providerAccountId: profile.sub, email: profile.email, userId: user.id },
      });
    } catch (e) {
      // 這個帳號已連結另一個 Google 帳號，或同時有其他請求連結了同一個 Google 帳號
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("already_linked");
      throw e;
    }
    notifyGoogleLinked(user.email, profile.email);
  }
  return NextResponse.redirect(appUrl("/settings?google=linked"));
}

/** 用 Google 登入：已連結 → 登入；Email 沒人用 → 建立帳號；Email 已有帳號 → 不自動合併 */
async function login(s: OAuthState, profile: Profile, linked: Linked, fail: Fail) {
  let userId = linked?.userId;
  if (!userId) {
    // 不自動合併既有帳號：避免控制同 Email 的 Google 帳號就能接管密碼帳號。
    // 請使用者先用密碼登入，再到帳號設定連結 Google。
    if (await db.user.findUnique({ where: { email: profile.email }, select: { id: true } })) return fail("email_exists");
    // 不開放自行註冊時，Google 也不能建立新帳號
    if (!(await isRegistrationOpen())) return fail("registration_closed");
    try {
      const user = await db.user.create({
        data: {
          email: profile.email,
          name: profile.name,
          passwordHash: null,
          oauthAccounts: { create: { provider: "google", providerAccountId: profile.sub, email: profile.email } },
        },
      });
      userId = user.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("email_exists");
      throw e;
    }
  }
  await createSession(userId);
  return NextResponse.redirect(appUrl(s.next));
}
