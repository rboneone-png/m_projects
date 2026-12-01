import { expect, test } from "@playwright/test";
import { APP, api, createUser, login, sleep, TRUSTED_IP_APP, uniqueEmail } from "./helpers";

// 測試伺服器設定：同帳號失敗 3 次鎖 3 秒；同 IP 失敗 5 次鎖定；同 IP 註冊每小時 3 次
let ipSeq = 0;
const freshIp = () => `10.${Date.now() % 250}.${Math.floor(++ipSeq / 250) % 250}.${ipSeq % 250}`;
const statuses = (rs: { status: number }[]) => rs.map((r) => r.status).join(",");

test.describe("帳號鎖定", () => {
  test("失敗 3 次鎖定，鎖定中連正確密碼也拒絕", async () => {
    const u = await createUser();
    const rs = [];
    for (let i = 0; i < 3; i++) rs.push(await login(u.email, "wrong-password", { ip: freshIp() }));
    expect(statuses(rs)).toBe("401,401,429");
    expect(Number(rs[2].headers.get("retry-after"))).toBeGreaterThan(0);
    expect(rs[2].body.error).toContain("嘗試次數過多");

    expect((await login(u.email)).status).toBe(429); // 正確密碼
    expect((await login(u.email.toUpperCase())).status).toBe(429); // 大小寫視為同一帳號
    expect((await login(u.email, undefined, { ip: freshIp() })).status).toBe(429); // 換 IP 也一樣

    const other = await createUser();
    expect((await login(other.email)).status).toBe(200); // 其他帳號不受影響
  });

  test("解鎖後可登入，成功登入會清除失敗次數", async () => {
    const u = await createUser();
    for (let i = 0; i < 3; i++) await login(u.email, "wrong-password");
    await sleep(3500);
    expect((await login(u.email)).status).toBe(200);
    const after = [await login(u.email, "wrong-password"), await login(u.email, "wrong-password")];
    expect(statuses(after)).toBe("401,401");
  });

  test("不存在的帳號一樣計次、一樣鎖定", async () => {
    const email = uniqueEmail("ghost");
    const rs = [];
    for (let i = 0; i < 3; i++) rs.push(await login(email, "x"));
    expect(statuses(rs)).toBe("401,401,429");
  });
});

test.describe("IP 限制（需設定 TRUSTED_IP_HEADER）", () => {
  test("同 IP 猜多個帳號：第 5 次鎖定，其他 IP 不受影響", async () => {
    const ip = freshIp();
    const rs = [];
    for (let i = 0; i < 5; i++) rs.push(await login(uniqueEmail("victim"), "x", { ip, base: TRUSTED_IP_APP }));
    expect(statuses(rs)).toBe("401,401,401,401,429");

    const u = await createUser();
    expect((await login(u.email, undefined, { ip, base: TRUSTED_IP_APP })).status).toBe(429);
    expect((await login(u.email, undefined, { ip: freshIp(), base: TRUSTED_IP_APP })).status).toBe(200);
  });

  test("同 IP 註冊：允許 3 次，第 4 次 429", async () => {
    const ip = freshIp();
    const rs = [];
    for (let i = 0; i < 4; i++)
      rs.push(
        await api("POST", "/api/auth/register", {
          base: TRUSTED_IP_APP,
          headers: { "x-forwarded-for": ip },
          body: { name: "R", email: uniqueEmail("reg") },
        }),
      );
    expect(statuses(rs)).toBe("200,200,200,429");
  });

  test("沒設定 TRUSTED_IP_HEADER 時，偽造的 X-Forwarded-For 無效", async () => {
    const ip = "6.6.6.6";
    const rs = [];
    for (let i = 0; i < 8; i++) rs.push(await login(uniqueEmail("spoof"), "x", { ip, base: APP }));
    expect(rs.every((r) => r.status === 401)).toBe(true);
    const u = await createUser();
    expect((await login(u.email, undefined, { ip, base: APP })).status).toBe(200); // 無法用偽造 IP 鎖住別人
  });
});
