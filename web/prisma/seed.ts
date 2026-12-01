import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();
const PASSWORD = "password123"; // 僅供本機開發

async function main() {
  await db.pendingAction.deleteMany();
  await db.task.deleteMany();
  await db.projectMember.deleteMany();
  await db.project.deleteMany();
  await db.session.deleteMany();
  await db.user.deleteMany();

  const passwordHash = await hashPassword(PASSWORD);
  const [amy, ben, carol] = await Promise.all(
    [
      ["Amy", "amy@example.com"],
      ["Ben", "ben@example.com"],
      ["Carol", "carol@example.com"],
    ].map(([name, email]) => db.user.create({ data: { name, email, passwordHash } })),
  );

  await db.project.create({
    data: {
      name: "官網改版",
      description: "2027 Q1 官網全面改版",
      members: {
        create: [
          { userId: amy.id, role: "owner" },
          { userId: ben.id, role: "editor" },
          { userId: carol.id, role: "viewer" },
        ],
      },
      tasks: {
        create: [
          { title: "需求訪談", status: "done", priority: "high", assigneeId: amy.id },
          { title: "設計首頁 Wireframe", status: "in_progress", priority: "high", assigneeId: amy.id },
          { title: "建立登入頁", status: "todo", priority: "medium", assigneeId: ben.id, dueDate: new Date(Date.now() - 86400000) },
          { title: "SEO 檢查", status: "todo", priority: "low" },
        ],
      },
    },
  });

  await db.project.create({
    data: {
      name: "Amy 的私人專案",
      description: "只有 Amy 看得到",
      members: { create: [{ userId: amy.id, role: "owner" }] },
      tasks: { create: [{ title: "整理筆記" }] },
    },
  });

  console.log(`已建立範例帳號（密碼皆為 ${PASSWORD}）：amy（owner）、ben（editor）、carol（viewer）@example.com`);
}

main().finally(() => db.$disconnect());
