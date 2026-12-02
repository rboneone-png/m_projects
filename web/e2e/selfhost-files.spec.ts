import { readFileSync, existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

// 自建版的 .bat 檔無法在 Linux 執行，這裡只守住「在 Windows 上容易出事的檔案格式」
// create-link.bat（一般用）與 reset.bat（刪除全部資料）都要守住
for (const [BAT, minMessages] of [["selfhost/create-link.bat", 5], ["selfhost/reset.bat", 6]] as const) test.describe(`${BAT.split("/")[1]} 的檔案格式`, () => {
  const bytes = readFileSync(BAT);

  test("只含 ASCII：cmd.exe 解析 UTF-8 的 .bat 不可靠（會把一行切成兩段執行），中文訊息放在 messages/*.txt", () => {
    const bad = [...bytes].findIndex((b) => b > 0x7f);
    expect(bad, `第 ${bad} 個位元組不是 ASCII`).toBe(-1);
  });

  test("換行是 CRLF（沒有單獨的 LF）", () => {
    const text = bytes.toString("latin1");
    expect(text).toContain("\r\n");
    expect(text.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });

  test("引用的每個訊息檔都存在、是合法的 UTF-8、沒有 BOM", () => {
    const refs = [...bytes.toString("latin1").matchAll(/messages\\([\w-]+\.txt)/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThanOrEqual(minMessages);
    for (const name of new Set(refs)) {
      const p = `selfhost/messages/${name}`;
      expect(existsSync(p), p).toBe(true);
      const b = readFileSync(p);
      expect(b.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), `${p} 不能有 BOM`).toBe(false);
      expect(() => new TextDecoder("utf-8", { fatal: true }).decode(b), `${p} 要是 UTF-8`).not.toThrow();
      expect(b.length, p).toBeGreaterThan(10);
    }
  });
});
