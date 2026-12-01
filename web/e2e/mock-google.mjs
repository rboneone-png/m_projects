// 模擬 Google OAuth / OpenID Connect，只供 E2E 測試使用。
// 和真正的 Google 一樣會檢查 client_secret、redirect_uri 與 PKCE（code_verifier）。
//   POST /__profile   設定下一次登入要回傳的 Google 使用者（與測試用的異常狀況）
//   GET  /__last      上一次授權請求的參數
//   GET  /authorize   使用者「同意」後立即導回 redirect_uri?code&state
//   POST /token       用授權碼換 id_token
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";

const PORT = Number(process.env.MOCK_GOOGLE_PORT ?? 4012);
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? "test-client";
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? "test-secret";

let nextProfile = { sub: "default", email: "default@gmail.com", email_verified: true, name: "Default" };
let lastAuthorize = null;
const codes = new Map(); // code → { profile, nonce, challenge, redirectUri }

const b64url = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    let body = "";
    for await (const c of req) body += c;

    if (req.method === "GET" && url.pathname === "/") return res.end("ok");
    if (url.pathname === "/__profile") {
      nextProfile = JSON.parse(body);
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/__last") return json(res, 200, lastAuthorize);

    if (url.pathname === "/authorize") {
      const q = Object.fromEntries(url.searchParams);
      lastAuthorize = q;
      const back = new URL(q.redirect_uri);
      back.searchParams.set("state", q.state);
      if (q.client_id !== CLIENT_ID) return json(res, 400, { error: "invalid_client" });
      if (nextProfile.cancel) back.searchParams.set("error", "access_denied");
      else {
        const code = randomBytes(16).toString("hex");
        codes.set(code, { profile: nextProfile, nonce: q.nonce, challenge: q.code_challenge, redirectUri: q.redirect_uri });
        back.searchParams.set("code", code);
      }
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }

    if (url.pathname === "/token" && req.method === "POST") {
      const f = Object.fromEntries(new URLSearchParams(body));
      const entry = codes.get(f.code);
      codes.delete(f.code); // 授權碼只能用一次
      if (!entry || f.client_id !== CLIENT_ID || f.client_secret !== CLIENT_SECRET || f.redirect_uri !== entry.redirectUri)
        return json(res, 400, { error: "invalid_grant" });
      const challenge = createHash("sha256").update(f.code_verifier ?? "").digest("base64url");
      if (challenge !== entry.challenge) return json(res, 400, { error: "invalid_grant", error_description: "PKCE" });

      const p = entry.profile;
      const now = Math.floor(Date.now() / 1000);
      const claims = {
        iss: p.badIss ? "https://evil.example" : "https://accounts.google.com",
        aud: p.badAud ? "someone-else" : CLIENT_ID,
        sub: p.sub,
        email: p.email,
        email_verified: p.email_verified,
        name: p.name,
        nonce: p.badNonce ? "wrong-nonce" : entry.nonce,
        iat: now,
        exp: p.expired ? now - 3600 : now + 3600,
      };
      return json(res, 200, { access_token: "x", token_type: "Bearer", id_token: `${b64url({ alg: "RS256" })}.${b64url(claims)}.sig` });
    }
    json(res, 404, { error: "not_found" });
  })
  .listen(PORT, () => console.log(`mock google listening on ${PORT}`));
