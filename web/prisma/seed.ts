import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  await db.task.deleteMany();
  await db.project.deleteMany();
  await db.member.deleteMany();

  const [amy, ben] = await Promise.all([
    db.member.create({ data: { name: "Amy", email: "amy@example.com" } }),
    db.member.create({ data: { name: "Ben", email: "ben@example.com" } }),
  ]);

  await db.project.create({
    data: {
      name: "官網改版",
      description: "2027 Q1 官網全面改版",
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
}

main().finally(() => db.$disconnect());
