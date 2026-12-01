// 建立全新的 E2E 測試資料庫（e2e/.tmp/test.db）並寫入範例資料。不會動到開發用的 dev.db。
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const tmp = path.resolve("e2e/.tmp");
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

const env = { ...process.env, DATABASE_URL: `file:${tmp}/test.db` };
execSync("npx prisma db push --skip-generate", { env, stdio: "inherit" });
execSync("npx tsx prisma/seed.ts", { env, stdio: "inherit" });
