import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod/v4";
import { db, STATUSES } from "@/lib/db";
import { parseDateOnly, toDateOnly } from "@/lib/dates";
import { assertMember } from "@/lib/permissions";
import { MAX_LABELS_PER_TASK } from "@/lib/labels";
import { MAX_BLOCKERS, wouldCycle } from "@/lib/dependencies";
import { nextDueDate, REPEATS } from "@/lib/recurrence";
import { reminderTimeZone } from "@/lib/reminders";
import { todayIn } from "@/lib/dates";
import { notifyAssigned, notifyStatus, notifyUnblocked, notifyWatchersStatus } from "@/lib/notifications";

export const PRIORITIES = ["low", "medium", "high"] as const;
export const LIMITS = { title: 200, description: 10_000, comment: 5_000 };

/** 可修改的任務欄位；未提供的欄位不變。assigneeId、dueDate 給 null 代表清除。 */
export const TaskPatch = z
  .object({
    title: z.string().trim().min(1, "標題不能是空的").max(LIMITS.title, `標題最多 ${LIMITS.title} 字`),
    description: z.string().max(LIMITS.description, `描述最多 ${LIMITS.description} 字`),
    status: z.enum(STATUSES),
    repeat: z.enum(REPEATS),
    estimateHours: z.number().positive("預估工時要大於 0").max(1000, "預估工時最多 1000 小時").nullable(),
    actualHours: z.number().positive("實際工時要大於 0").max(1000, "實際工時最多 1000 小時").nullable(),
    priority: z.enum(PRIORITIES),
    assigneeId: z.string().min(1).nullable(),
    dueDate: z.string().nullable(), // "YYYY-MM-DD"
    blockerIds: z.array(z.string().min(1)).max(MAX_BLOCKERS, `最多 ${MAX_BLOCKERS} 個前置任務`),
    labelIds: z.array(z.string().min(1)).max(MAX_LABELS_PER_TASK, `每個任務最多 ${MAX_LABELS_PER_TASK} 個標籤`),
  })
  .partial()
  .strict();
export type TaskPatch = z.infer<typeof TaskPatch>;

/** 觸發者：name 用於通知訊息；viaAi 表示透過 AI 提案執行 */
type Actor = { userId: string; name: string; viaAi?: boolean };

/** AI 給的截止日可能是完整 ISO 時間，只取日期部分 */
export const normalizeDue = (s: string | undefined) => (s ? s.slice(0, 10) : undefined);

function parseDue(v: string | null | undefined): Date | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = parseDateOnly(v);
  if (!d) throw new TaskInputError("截止日格式應為 YYYY-MM-DD");
  return d;
}

export class TaskInputError extends Error {}

/** 建立任務並記錄「建立」活動。呼叫前需已確認編輯權限。 */
export async function createTask(
  projectId: string,
  input: { title: string; description?: string; priority?: string; assigneeId?: string | null; dueDate?: string | null },
  actor: Actor,
) {
  const p = TaskPatch.parse({ ...input, description: input.description ?? "" });
  if (p.assigneeId) await assertMember(projectId, p.assigneeId);
  const task = await db.task.create({
    data: {
      projectId,
      title: p.title!,
      description: p.description ?? "",
      priority: p.priority ?? "medium",
      position: Date.now(),
      assigneeId: p.assigneeId ?? null,
      dueDate: parseDue(p.dueDate) ?? null,
      activities: { create: { actorId: actor.userId, field: "created", toValue: p.title, viaAi: !!actor.viaAi } },
    },
  });
  if (task.assigneeId) await notifyAssigned(task.assigneeId, task, { id: actor.userId, name: actor.name }, actor.viaAi);
  return task;
}

/** 更新任務，並為每個實際變更的欄位記一筆活動。呼叫前需已確認編輯權限。 */
export async function updateTask(taskId: string, patch: TaskPatch, actor: Actor) {
  const task = await db.task.findUniqueOrThrow({ where: { id: taskId }, include: { assignee: { select: { name: true } } } });
  const data: Record<string, unknown> = {};
  const changes: { field: string; fromValue: string | null; toValue: string | null }[] = [];
  const change = (field: string, from: string | null, to: string | null) => changes.push({ field, fromValue: from, toValue: to });

  for (const f of ["title", "description", "status", "priority", "repeat"] as const) {
    const v = patch[f];
    if (v !== undefined && v !== task[f]) {
      data[f] = v;
      if (f === "status") data.position = Date.now(); // 換欄就放到新欄最下面
      // 描述可能很長，活動紀錄只記「已修改」
      change(f, f === "description" ? null : task[f], f === "description" ? null : v);
    }
  }

  if (patch.estimateHours !== undefined) {
    const next = patch.estimateHours === null ? null : Math.round(patch.estimateHours * 100) / 100; // 最多兩位小數
    if (next !== task.estimateHours) {
      data.estimateHours = next;
      change("estimate", task.estimateHours === null ? null : String(task.estimateHours), next === null ? null : String(next));
    }
  }

  if (patch.actualHours !== undefined) {
    const next = patch.actualHours === null ? null : Math.round(patch.actualHours * 100) / 100;
    if (next !== task.actualHours) {
      data.actualHours = next;
      change("actual", task.actualHours === null ? null : String(task.actualHours), next === null ? null : String(next));
    }
  }

  if (patch.assigneeId !== undefined && patch.assigneeId !== task.assigneeId) {
    let toName: string | null = null;
    if (patch.assigneeId) {
      await assertMember(task.projectId, patch.assigneeId);
      toName = (await db.user.findUnique({ where: { id: patch.assigneeId }, select: { name: true } }))?.name ?? null;
    }
    data.assigneeId = patch.assigneeId;
    change("assignee", task.assignee?.name ?? null, toName);
  }

  const due = parseDue(patch.dueDate);
  if (due !== undefined) {
    const before = task.dueDate ? toDateOnly(task.dueDate) : null;
    const after = due ? toDateOnly(due) : null;
    if (before !== after) {
      data.dueDate = due;
      change("dueDate", before, after);
    }
  }

  const extra: Prisma.PrismaPromise<unknown>[] = [];
  if (patch.labelIds !== undefined) {
    const ids = [...new Set(patch.labelIds)];
    const wanted = await db.label.findMany({ where: { id: { in: ids }, projectId: task.projectId }, select: { id: true, name: true } });
    if (wanted.length !== ids.length) throw new TaskInputError("標籤不存在或不屬於這個專案");
    const current = await db.taskLabel.findMany({ where: { taskId }, include: { label: { select: { name: true } } } });
    const same = current.length === ids.length && current.every((c) => ids.includes(c.labelId));
    if (!same) {
      const names = (xs: { name: string }[]) => (xs.length ? xs.map((x) => x.name).sort().join("、") : null);
      change("labels", names(current.map((c) => c.label)), names(wanted));
      extra.push(db.taskLabel.deleteMany({ where: { taskId } }), db.taskLabel.createMany({ data: ids.map((labelId) => ({ taskId, labelId })) }));
    }
  }

  if (patch.blockerIds !== undefined) {
    const ids = [...new Set(patch.blockerIds)];
    if (ids.includes(taskId)) throw new TaskInputError("任務不能等自己");
    const found = await db.task.findMany({ where: { id: { in: ids }, projectId: task.projectId }, select: { id: true, title: true } });
    if (found.length !== ids.length) throw new TaskInputError("前置任務不存在或不屬於這個專案");
    const current = await db.taskDependency.findMany({ where: { taskId }, include: { blocker: { select: { title: true } } } });
    if (!(current.length === ids.length && current.every((c) => ids.includes(c.blockerId)))) {
      const all = await db.taskDependency.findMany({ where: { task: { projectId: task.projectId }, taskId: { not: taskId } }, select: { taskId: true, blockerId: true } });
      const edges = new Map<string, string[]>();
      for (const e of all) edges.set(e.taskId, [...(edges.get(e.taskId) ?? []), e.blockerId]);
      if (wouldCycle(edges, taskId, ids)) throw new TaskInputError("這樣會變成互相等待（A 等 B、B 又等 A），請換一個");
      const titles = (xs: { title: string }[]) => (xs.length ? xs.map((x) => x.title).join("、") : null);
      change("blockers", titles(current.map((c) => c.blocker)), titles(found));
      extra.push(db.taskDependency.deleteMany({ where: { taskId } }), db.taskDependency.createMany({ data: ids.map((blockerId) => ({ taskId, blockerId })) }));
    }
  }

  if (!changes.length) return task;
  const [updated] = await db.$transaction([
    db.task.update({ where: { id: taskId }, data }),
    ...extra,
    db.taskActivity.createMany({
      data: changes.map((c) => ({ ...c, taskId, actorId: actor.userId, viaAi: !!actor.viaAi })),
    }),
  ]);

  if (data.status === "done" && updated.repeat !== "none") await spawnNextRepeat(updated, actor);
  if (data.status === "done") await notifyUnblocked(updated.id, { id: actor.userId, name: actor.name });

  // 通知：新負責人收到「指派」；否則負責人收到「狀態變更」（同時發生時只發指派，避免重複）
  const who = { id: actor.userId, name: actor.name };
  const assignedNow = data.assigneeId !== undefined && updated.assigneeId;
  if (assignedNow) await notifyAssigned(updated.assigneeId!, updated, who, actor.viaAi);
  else if (data.status !== undefined) await notifyStatus(updated.assigneeId, updated, updated.status, who, actor.viaAi);
  if (data.status !== undefined) await notifyWatchersStatus(updated, updated.status, who, actor.viaAi);
  return updated;
}

/** 任務詳情（給頁面與 API）：含留言與活動紀錄 */
export async function getTaskDetail(taskId: string) {
  return db.task.findUniqueOrThrow({
    where: { id: taskId },
    include: {
      assignee: { select: { id: true, name: true } },
      comments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { author: { select: { id: true, name: true } }, reactions: { orderBy: { createdAt: "asc" }, select: { emoji: true, userId: true, user: { select: { name: true } } } } },
      },
      checklist: { orderBy: [{ position: "asc" }, { id: "asc" }] },
      attachments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, filename: true, mimeType: true, size: true, createdAt: true, uploader: { select: { id: true, name: true } } },
      },
      activities: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
        include: { actor: { select: { name: true } } },
      },
    },
  });
}

/**
 * 看板拖曳：把任務移到某一欄，並放在 beforeId 這張卡片的前面（沒給或找不到就放最下面）。
 * 換欄會照一般的狀態變更記錄活動與通知；同一欄內調整順序不記活動。呼叫前需已確認編輯權限。
 */
export async function moveTask(taskId: string, to: { status: (typeof STATUSES)[number]; beforeId?: string | null }, actor: Actor) {
  const task = await db.task.findUniqueOrThrow({ where: { id: taskId }, select: { id: true, projectId: true, status: true } });
  if (to.status !== task.status) await updateTask(taskId, { status: to.status }, actor);

  const column = await db.task.findMany({
    where: { projectId: task.projectId, status: to.status, id: { not: taskId } },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, position: true },
  });
  const at = to.beforeId ? column.findIndex((t) => t.id === to.beforeId) : -1;
  const order = [...column.map((t) => t.id)];
  order.splice(at === -1 ? order.length : at, 0, taskId);

  // 以現在時間為基準重新編號，之後新增的任務（用當下時間）一定排在後面
  const base = Date.now() - order.length;
  const current = new Map(column.map((t) => [t.id, t.position]));
  const writes = order
    .map((id, i) => ({ id, position: base + i }))
    .filter((w) => w.id === taskId || current.get(w.id) !== w.position);
  await db.$transaction(writes.map((w) => db.task.update({ where: { id: w.id }, data: { position: w.position }, select: { id: true } })));
}

/** 重複任務完成 → 建立下一次（複製標題、描述、優先級、負責人、重複設定與檢查清單；截止日往後推）。同一個任務只會產生一次。 */
async function spawnNextRepeat(done: { id: string; projectId: string; title: string; description: string; priority: string; assigneeId: string | null; dueDate: Date | null; repeat: string; estimateHours: number | null }, actor: Actor) {
  try {
    if (await db.taskRepeat.findUnique({ where: { sourceId: done.id }, select: { nextId: true } })) return;
    const today = todayIn(reminderTimeZone());
    const due = nextDueDate(done.dueDate ? toDateOnly(done.dueDate) : today, done.repeat as "daily" | "weekly" | "monthly", today);
    const items = await db.checklistItem.findMany({ where: { taskId: done.id }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { text: true } });
    await db.$transaction(async (tx) => {
    const next = await tx.task.create({
      data: {
        projectId: done.projectId,
        title: done.title,
        description: done.description,
        priority: done.priority,
        assigneeId: done.assigneeId,
        dueDate: parseDateOnly(due),
        repeat: done.repeat,
        estimateHours: done.estimateHours,
        position: Date.now(),
        checklist: { create: items.map((c, i) => ({ text: c.text, position: i })) },
        activities: { create: { actorId: actor.userId, field: "created", fromValue: "repeat", toValue: done.title, viaAi: !!actor.viaAi } },
      },
    });
    // 同一個任務只會產生一次：sourceId 是主鍵，同時完成兩次時後到的這筆會失敗並整筆還原
    await tx.taskRepeat.create({ data: { sourceId: done.id, nextId: next.id } });
    });
  } catch (e) {
    // 建立下一次失敗不能讓「標成完成」失敗（可能是另一個請求同時搶先建立了）
    console.error("[repeat] 建立下一次失敗", e);
  }
}
