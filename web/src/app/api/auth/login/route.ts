import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { readJson, str } from "@/lib/api";
import { clientIp, hit, lockedFor, reset, RULES, waitMessage } from "@/lib/rateLimit";

// 帳號不存在時也跑一次相同成本的密碼驗證，讓回應時間無法用來判斷帳號是否存在
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("dummy-password-for-timing"));

const tooMany = (seconds: number) =>
  NextResponse.json({ error: waitMessage(seconds) }, { status: 429, headers: { "Retry-After": String(seconds) } });

export async function POST(req: Request) {
  const body = await readJson(req);
  const email = str(body.email).toLowerCase().slice(0, 254);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return NextResponse.json({ error: "請輸入 Email 與密碼" }, { status: 400 });

  // 以帳號計次（帳號不存在也一樣計，不洩漏是否存在）；有設定可信任 IP 標頭時另以 IP 計次
  const accountKey = `login:account:${email}`;
  const ip = clientIp(req);
  const ipKey = ip ? `login:ip:${ip}` : null;

  // 鎖定中：直接拒絕，連密碼都不檢查
  const wait = Math.max(await lockedFor(accountKey), ipKey ? await lockedFor(ipKey) : 0);
  if (wait) return tooMany(wait);

  const user = await db.user.findUnique({ where: { email } });
  // 帳號不存在、或只用 Google 登入（沒有密碼）時，同樣跑一次假的驗證，回應一致
  const ok = user?.passwordHash
    ? await verifyPassword(password, user.passwordHash)
    : (await verifyPassword(password, await getDummyHash()), false);

  if (!user || !ok) {
    const locked = Math.max(await hit(accountKey, RULES.loginAccount), ipKey ? await hit(ipKey, RULES.loginIp) : 0);
    if (locked) return tooMany(locked);
    // 帳號不存在或密碼錯誤回同一個訊息，避免被用來探測帳號
    return NextResponse.json({ error: "Email 或密碼錯誤" }, { status: 401 });
  }

  await reset(accountKey); // 成功登入就清掉該帳號的失敗紀錄（IP 的不清，避免用自己帳號洗掉計數）
  await createSession(user.id);
  return NextResponse.json({ id: user.id, name: user.name, email: user.email });
}
