import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/mail";

/**
 * Google 登入（OpenID Connect 授權碼流程 + PKCE）。
 * 設定 GOOGLE_CLIENT_ID 與 GOOGLE_CLIENT_SECRET 才會啟用。
 * Google Cloud Console 的「已授權的重新導向 URI」要填：{APP_URL}/api/auth/google/callback
 */
export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    // 以下端點可用環境變數覆寫，只給 E2E 測試指向模擬的 Google
    authUrl: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
    issuers: process.env.GOOGLE_ISSUER ? [process.env.GOOGLE_ISSUER] : ["https://accounts.google.com", "accounts.google.com"],
    // 回呼網址一律用 APP_URL，不用請求的 Host
    redirectUri: appUrl("/api/auth/google/callback"),
  };
}

export const isGoogleEnabled = () => googleConfig() !== null;

export const OAUTH_COOKIE = "oauth_google";
const b64url = (b: Buffer) => b.toString("base64url");

/** 這次登入流程的暫存資料，放在短效 httpOnly cookie */
export type OAuthState = {
  state: string; // 防 CSRF：回呼時必須和網址上的 state 相同
  verifier: string; // PKCE：只有發起登入的瀏覽器有
  nonce: string; // 防重放：必須出現在 Google 回傳的 id_token 裡
  mode: "login" | "link";
  userId?: string; // link 模式：發起連結的帳號
  next: string; // 完成後要回到的站內路徑
};

export function newOAuthState(mode: OAuthState["mode"], next: string, userId?: string): OAuthState {
  return { state: b64url(randomBytes(32)), verifier: b64url(randomBytes(32)), nonce: b64url(randomBytes(16)), mode, userId, next };
}

export function authorizationUrl(cfg: NonNullable<ReturnType<typeof googleConfig>>, s: OAuthState) {
  const url = new URL(cfg.authUrl);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: s.state,
    nonce: s.nonce,
    code_challenge: b64url(createHash("sha256").update(s.verifier).digest()),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

export const encodeState = (s: OAuthState) => Buffer.from(JSON.stringify(s)).toString("base64url");
export function decodeState(v: string | undefined): OAuthState | null {
  if (!v) return null;
  try {
    const s = JSON.parse(Buffer.from(v, "base64url").toString("utf8"));
    return s && typeof s.state === "string" && typeof s.verifier === "string" && typeof s.nonce === "string" ? s : null;
  } catch {
    return null;
  }
}

/** 只允許站內相對路徑，避免 open redirect */
export const safeNext = (v: string | null | undefined) => (v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/");

export type GoogleProfile = { sub: string; email: string; name: string };

export class GoogleError extends Error {
  constructor(public code: "failed" | "unverified") {
    super(code);
  }
}

/**
 * 用授權碼換 id_token 並驗證內容。
 * id_token 是伺服器直接透過 TLS 向 Google token 端點取得（不經過瀏覽器），
 * 依 OpenID Connect Core 3.1.3.7，這種情況可用 TLS 驗證發行者、不另外驗簽；
 * 其餘欄位（iss、aud、exp、nonce、email_verified）全部檢查。
 */
export async function exchangeCode(cfg: NonNullable<ReturnType<typeof googleConfig>>, code: string, s: OAuthState): Promise<GoogleProfile> {
  const res = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
      code_verifier: s.verifier,
    }),
  });
  if (!res.ok) throw new GoogleError("failed");
  const { id_token } = (await res.json()) as { id_token?: string };
  const parts = id_token?.split(".");
  if (!parts || parts.length !== 3) throw new GoogleError("failed");

  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new GoogleError("failed");
  }
  const now = Math.floor(Date.now() / 1000);
  const audOk = c.aud === cfg.clientId || (Array.isArray(c.aud) && c.aud.includes(cfg.clientId));
  if (
    !cfg.issuers.includes(String(c.iss)) ||
    !audOk ||
    typeof c.exp !== "number" ||
    c.exp < now - 60 ||
    c.nonce !== s.nonce ||
    typeof c.sub !== "string" ||
    !c.sub ||
    typeof c.email !== "string"
  )
    throw new GoogleError("failed");
  if (c.email_verified !== true) throw new GoogleError("unverified");

  const email = c.email.toLowerCase().slice(0, 254);
  const name = (typeof c.name === "string" && c.name.trim() ? c.name.trim() : email.split("@")[0]).slice(0, 100);
  return { sub: c.sub, email, name };
}
