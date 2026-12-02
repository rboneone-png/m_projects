import path from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * E2E 測試：啟動「模擬 Claude API」、「模擬 Google」與兩個 App 伺服器（共用測試資料庫）。
 * 先執行 `npm run build`，再 `npm run test:e2e`（會先重建測試資料庫）。
 */
const TMP = path.resolve(__dirname, "e2e/.tmp");
export const APP = "http://localhost:3123";
/** 信任 X-Forwarded-For 的伺服器，專門測 IP 次數限制 */
export const TRUSTED_IP_APP = "http://localhost:3125";

// 測試程序本身也會直接讀寫測試資料庫、信件與模擬 API 紀錄
process.env.DATABASE_URL = `file:${TMP}/test.db`;
process.env.MAIL_DEV_OUTBOX = `${TMP}/outbox.jsonl`;
process.env.MOCK_LOG = `${TMP}/mock.log`;
process.env.MOCK_WEBHOOK_LOG = `${TMP}/webhook.log`;

const appEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  MAIL_DEV_OUTBOX: process.env.MAIL_DEV_OUTBOX,
  ANTHROPIC_API_KEY: "test-key", // 假金鑰：所有請求都送到下面的模擬伺服器
  ANTHROPIC_BASE_URL: "http://localhost:4010",
  // 測試用的低門檻，讓鎖定、摘要等行為能在幾秒內觸發
  LOGIN_MAX_ATTEMPTS: "3",
  LOGIN_LOCK_MINUTES: "0.05", // 3 秒
  LOGIN_IP_MAX_ATTEMPTS: "5",
  REGISTER_IP_MAX_PER_HOUR: "3",
  MAIL_MAX_PER_HOUR: "3",
  SUMMARY_TRIGGER_MESSAGES: "6",
  SUMMARY_KEEP_MESSAGES: "2",
  CRON_SECRET: "test-cron-secret",
  // 全站管理者（AI 使用管理）；預設每人每天上限調高，個別測試再自行設定
  ADMIN_EMAILS: "admin-e2e@example.com",
  AI_DEFAULT_DAILY_LIMIT: "1000",
  REPORT_MAX_PER_HOUR: "2",
  // 外部通知：測試時允許連到本機的模擬接收端；LINE 也指向模擬端
  WEBHOOK_ALLOW_PRIVATE: "1",
  LINE_PUSH_URL: "http://localhost:4014/line/push",
  UPLOAD_DIR: path.resolve("e2e/.tmp/uploads"),
  UPLOAD_MAX_MB: "1",
  // 自動週報：測試時每天、任何時間都可以產生（由測試呼叫排程端點觸發）
  REPORT_WEEKDAY: "daily",
  REPORT_HOUR: "0",
  RISK_HOUR: "0", // 每日風險提醒：任何時間都可以檢查（由測試呼叫排程端點觸發）
};

// 伺服器的錯誤輸出只在 CI 顯示（部分測試會故意觸發錯誤，本機看起來很吵）
const stderr = process.env.CI ? ("pipe" as const) : ("ignore" as const);

export default defineConfig({
  testDir: "e2e",
  // 測試共用一個資料庫，依序執行
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: APP, trace: "off" }, // 除錯時改用 --trace on
  webServer: [
    {
      command: "node e2e/mock-claude.mjs",
      url: "http://localhost:4010",
      env: { MOCK_PORT: "4010", MOCK_LOG: process.env.MOCK_LOG },
      stderr,
    },
    {
      command: "node e2e/mock-webhook.mjs",
      url: "http://localhost:4014/health",
      env: { MOCK_WEBHOOK_PORT: "4014", MOCK_WEBHOOK_LOG: `${TMP}/webhook.log` },
      stderr,
    },
    {
      command: "node e2e/mock-google.mjs",
      url: "http://localhost:4012",
      env: { MOCK_GOOGLE_PORT: "4012", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" },
      stderr,
    },
    {
      command: "npx next start -p 3123",
      url: `${APP}/login`,
      env: {
        ...appEnv,
        APP_URL: APP,
        // Google 登入指向模擬的 Google（只有這台伺服器啟用 Google 登入）
        GOOGLE_CLIENT_ID: "test-client",
        GOOGLE_CLIENT_SECRET: "test-secret",
        GOOGLE_AUTH_URL: "http://localhost:4012/authorize",
        GOOGLE_TOKEN_URL: "http://localhost:4012/token",
      },
      stderr,
    },
    {
      command: "npx next start -p 3125",
      url: `${TRUSTED_IP_APP}/login`,
      // 這台另外開內建排程（每 3 秒）測試截止日提醒
      env: { ...appEnv, APP_URL: TRUSTED_IP_APP, TRUSTED_IP_HEADER: "x-forwarded-for", REMINDER_INTERVAL_MINUTES: "0.05", REPORT_WEEKDAY: "off", RISK_HOUR: "off" },
      stderr,
    },
  ],
});
