import "server-only";
import { db } from "@/lib/db";

const withSuffix = (s: string, max: number) => {
  const suffix = "（複本）";
  return (s.length + suffix.length > max ? s.slice(0, max - suffix.length) : s) + suffix;
};

/**
 * 複製任務：標題加上「（複本）」，複製描述、優先級、負責人、截止日、重複設定、標籤與檢查清單（全部變回未勾選）；
 * 狀態回到待辦；不複製留言、附件、前置任務與活動紀錄。呼叫前需已確認編輯權限。
 */
export async function duplicateTask(taskId: string, actorId: string) {
  const t = await db.task.findUniqueOrThrow({
    where: { id: taskId },
    include: { labels: { select: { labelId: true } }, checklist: { orderBy: [{ position: "asc" }, { id: "asc" }], select: { text: true } } },
  });
  const title = withSuffix(t.title, 200);
  return db.task.create({
    data: {
      projectId: t.projectId,
      title,
      description: t.description,
      priority: t.priority,
      assigneeId: t.assigneeId,
      dueDate: t.dueDate,
      repeat: t.repeat,
      estimateHours: t.estimateHours,
      position: Date.now(),
      labels: { create: t.labels.map((l) => ({ labelId: l.labelId })) },
      checklist: { create: t.checklist.map((c, i) => ({ text: c.text, position: i })) },
      activities: { create: { actorId, field: "created", toValue: title } },
    },
    select: { id: true, projectId: true },
  });
}

/**
 * 複製專案當範本：新專案的擁有者是複製的人。複製標籤、任務（標題、描述、優先級、重複設定、標籤、檢查清單、
 * 任務之間的前置關係）；任務全部回到待辦，不帶負責人與截止日；不複製成員、留言、附件、AI 對話、週報與自動週報設定。
 * 呼叫前需已確認是原專案的擁有者。
 */
export async function duplicateProject(projectId: string, userId: string) {
  const src = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      labels: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      tasks: {
        orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        include: { labels: { select: { labelId: true } }, checklist: { orderBy: [{ position: "asc" }, { id: "asc" }], select: { text: true } }, blockedBy: { select: { blockerId: true } } },
      },
    },
  });

  return db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: { name: withSuffix(src.name, 100), description: src.description, members: { create: { userId, role: "owner" } } },
      select: { id: true, name: true },
    });
    const labelMap = new Map<string, string>();
    for (const l of src.labels) labelMap.set(l.id, (await tx.label.create({ data: { projectId: project.id, name: l.name, color: l.color }, select: { id: true } })).id);

    const taskMap = new Map<string, string>();
    const base = Date.now();
    for (const [i, t] of src.tasks.entries()) {
      const created = await tx.task.create({
        data: {
          projectId: project.id,
          title: t.title,
          description: t.description,
          priority: t.priority,
          repeat: t.repeat,
          estimateHours: t.estimateHours,
          position: base + i,
          labels: { create: t.labels.filter((l) => labelMap.has(l.labelId)).map((l) => ({ labelId: labelMap.get(l.labelId)! })) },
          checklist: { create: t.checklist.map((c, k) => ({ text: c.text, position: k })) },
          activities: { create: { actorId: userId, field: "created", toValue: t.title } },
        },
        select: { id: true },
      });
      taskMap.set(t.id, created.id);
    }
    const deps = src.tasks.flatMap((t) => t.blockedBy.filter((b) => taskMap.has(b.blockerId)).map((b) => ({ taskId: taskMap.get(t.id)!, blockerId: taskMap.get(b.blockerId)! })));
    if (deps.length) await tx.taskDependency.createMany({ data: deps });
    return { ...project, tasks: src.tasks.length };
  }, { timeout: 30_000 });
}
