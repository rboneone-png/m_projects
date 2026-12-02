// 在伺服器上產生「設定密碼」的一次性連結（不需要寄信、不需要已有帳號登入）。
// 用在：第一次建立管理者帳號、管理者自己忘記密碼（沒辦法登入管理頁）。
//
//   node scripts/create-link.mjs <email> [姓名]
//
// - 這個 Email 還沒有帳號 → 產生「建立帳號」連結（3 天內有效）；姓名沒填就用 Email @ 前面那段，之後可以在帳號設定改名
// - 已經有帳號 → 產生「重設密碼」連結（24 小時內有效）
// 連結只印在標準輸出（stdout）；說明文字印在 stderr，方便把連結直接複製或導到檔案。
// token 的格式與雜湊和 src/lib/emailTokens.ts 相同，連結用 APP_URL 組成。
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";

const { PrismaClient } = createRequire(import.meta.url)("@prisma/client");
const say = (m) => console.error(m);
const die = (m) => {
  say(`錯誤：${m}`);
  process.exit(1);
};

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) die("請提供有效的 Email，例如：node scripts/create-link.mjs you@example.com");
const base = (process.env.APP_URL ?? "").trim();
if (!/^https?:\/\/\S+$/.test(base)) die("APP_URL 沒有設定（要填網站網址，例如 https://my-pc.tail1234.ts.net）");

const db = new PrismaClient();
try {
  const existing = await db.user.findUnique({ where: { email } });
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const signup = !existing;
  const ttlMs = signup ? 3 * 24 * 3600_000 : 24 * 3600_000;
  const name = (process.argv[3] ?? "").trim().slice(0, 100) || email.split("@")[0];

  await db.$transaction([
    // 同一 Email 還沒用的舊連結一併作廢（和網站上「重新產生」一樣）
    db.emailToken.deleteMany({ where: { email, type: signup ? "signup" : "reset", usedAt: null } }),
    db.emailToken.create({
      data: {
        tokenHash,
        type: signup ? "signup" : "reset",
        email,
        name: signup ? name : null,
        userId: existing?.id ?? null,
        expiresAt: new Date(Date.now() + ttlMs),
      },
    }),
  ]);

  say(signup ? `這個 Email 還沒有帳號：下面是「建立帳號」連結（3 天內有效，只能用一次）。姓名：${name}` : `${email} 已經有帳號：下面是「重設密碼」連結（24 小時內有效，只能用一次）。`);
  console.log(new URL(`/set-password?token=${encodeURIComponent(token)}`, base).toString());
} finally {
  await db.$disconnect();
}
