import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

/**
 * 升級安全：自架的 docker-entrypoint 用 `prisma db push`（不加 --accept-data-loss）套用新資料表結構。
 * 如果 schema 改動讓 Prisma 要求 --accept-data-loss（例如在「既有資料表」加唯一限制），
 * 使用者按 update.bat 之後網站會一直重啟。這個測試用「第一版」的 schema 建立有資料的資料庫，
 * 再套用目前的 schema，確認不需要 --accept-data-loss 就成功，而且資料還在。
 */
test("從第一版資料庫升級到目前的 schema：不需要 --accept-data-loss，資料完整保留", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upgrade-"));
  const url = `file:${dir}/upgrade.db`;
  const env = { ...process.env, DATABASE_URL: url };
  const run = (cmd: string) => execSync(cmd, { env, stdio: "pipe", encoding: "utf8" });
  try {
    run("npx prisma db push --skip-generate --schema e2e/fixtures/schema-v1.prisma");
    const sql = path.join(dir, "seed.sql");
    fs.writeFileSync(
      sql,
      [
        "INSERT INTO User (id, name, email, createdAt) VALUES ('u1', '舊使用者', 'old@example.com', 0);",
        "INSERT INTO Project (id, name, description, createdAt) VALUES ('p1', '舊專案', '', 0);",
        "INSERT INTO ProjectMember (projectId, userId, role, createdAt) VALUES ('p1', 'u1', 'owner', 0);",
        "INSERT INTO Task (id, title, description, status, priority, createdAt, updatedAt, projectId, assigneeId) VALUES ('t1', '舊任務', '', 'in_progress', 'high', 0, 0, 'p1', 'u1');",
      ].join("\n"),
    );
    run(`npx prisma db execute --schema e2e/fixtures/schema-v1.prisma --file ${sql}`);

    // 這就是 docker-entrypoint.sh 做的事：沒有 --accept-data-loss
    const out = run("npx prisma db push --skip-generate");
    expect(out).toContain("in sync");

    const db = new PrismaClient({ datasources: { db: { url } } });
    try {
      const t = await db.task.findUniqueOrThrow({ where: { id: "t1" }, include: { assignee: true } });
      expect(t).toMatchObject({ title: "舊任務", status: "in_progress", priority: "high", position: 0, repeat: "none" });
      expect(t.assignee?.email).toBe("old@example.com");
      expect(await db.user.count()).toBe(1);
      expect(await db.projectMember.count()).toBe(1);
      // 新功能的資料表都在、可以用
      await db.calendarFeed.create({ data: { userId: "u1", token: "x".repeat(43) } });
      await db.label.create({ data: { projectId: "p1", name: "新標籤" } });
      expect(await db.taskRepeat.count()).toBe(0);
    } finally {
      await db.$disconnect();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
