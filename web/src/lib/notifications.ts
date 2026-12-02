import "server-only";
import { db } from "@/lib/db";
import { appUrl, sendMailInBackground } from "@/lib/mail";
import { forwardToChannels } from "@/lib/channels";
import { mentionIds, mentionsToPlain } from "@/lib/mentions";

/** 可以靜音的通知類型（其餘與「我」直接相關的不能關） */
export const MUTABLE_TYPES: Record<string, string> = {
  comment: "任務有新留言",
  status: "任務狀態變更",
  unblocked: "前置任務完成、任務可以開始",
  due_soon: "任務快到期提醒",
  overdue: "任務逾期提醒",
  report: "每週專案週報",
  risk: "每日風險提醒",
};

export type NotificationType = "assigned" | "status" | "comment" | "member_added" | "role_changed" | "mention" | "due_soon" | "overdue" | "report" | "risk" | "unblocked";

type Input = {
  type: NotificationType;
  actor: { id: string; name: string };
  projectId: string;
  taskId?: string;
  message: string; // 一句話，例如「Amy 把任務「登入頁」指派給你」
  link: string; // 站內路徑
};

/**
 * 發通知給多位使用者：自動去重、排除觸發者本人。
 * 有開啟 Email 通知的人另外寄信。通知失敗只記 log，不影響主要操作。
 */
export async function notify(recipientIds: (string | null | undefined)[], n: Input) {
  try {
    const ids = [...new Set(recipientIds.filter((id): id is string => !!id && id !== n.actor.id))];
    if (!ids.length) return;
    // 只通知目前仍是專案成員的人
    const members = await db.projectMember.findMany({
      where: { projectId: n.projectId, userId: { in: ids } },
      include: { user: { select: { id: true, email: true, emailNotifications: true } } },
    });
    // 靜音這種通知的人不發
    const muted = new Set((await db.notificationMute.findMany({ where: { type: n.type, userId: { in: ids } }, select: { userId: true } })).map((x) => x.userId));
    const targets = members.filter((m) => !muted.has(m.userId));
    if (!targets.length) return;

    await db.notification.createMany({
      data: targets.map((m) => ({
        userId: m.userId,
        type: n.type,
        actorName: n.actor.name,
        projectId: n.projectId,
        taskId: n.taskId,
        message: n.message,
        link: n.link,
      })),
    });

    // 轉發到使用者設定的 Discord／Slack／LINE／Webhook（背景進行，不拖慢主要操作）
    void forwardToChannels(targets.map((m) => m.userId), { type: n.type, message: n.message, link: n.link, actor: n.actor.name, at: new Date().toISOString() });

    for (const m of targets) {
      if (!m.user.emailNotifications) continue;
      sendMailInBackground({
        to: m.user.email,
        subject: `[M Projects] ${n.message}`.slice(0, 150),
        text: `${n.message}\n\n查看：${appUrl(n.link)}\n\n不想收到 Email 通知，可以到帳號設定關閉：${appUrl("/settings")}`,
      });
    }
  } catch (e) {
    console.error("[notify] 發送通知失敗", e);
  }
}

export const taskLink = (projectId: string, taskId: string) => `/projects/${projectId}/tasks/${taskId}`;
const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
export const statusLabel = (s: string) => STATUS[s] ?? s;
const aiTag = (viaAi?: boolean) => (viaAi ? "（透過 AI）" : "");

/** 任務的關注者：負責人＋曾經留言的人＋按了「關注」的人 */
export async function taskWatchers(taskId: string) {
  const [task, commenters, watchers] = await Promise.all([
    db.task.findUnique({ where: { id: taskId }, select: { assigneeId: true } }),
    db.comment.findMany({ where: { taskId }, select: { authorId: true }, distinct: ["authorId"] }),
    db.taskWatch.findMany({ where: { taskId }, select: { userId: true } }),
  ]);
  return [task?.assigneeId, ...commenters.map((c) => c.authorId), ...watchers.map((w) => w.userId)];
}

// ---- 各種事件 ----
type Actor = { id: string; name: string };
type TaskRef = { id: string; title: string; projectId: string };

export const notifyAssigned = (assigneeId: string, task: TaskRef, actor: Actor, viaAi?: boolean) =>
  notify([assigneeId], {
    type: "assigned",
    actor,
    projectId: task.projectId,
    taskId: task.id,
    message: `${actor.name} 把任務「${task.title}」指派給你${aiTag(viaAi)}`,
    link: taskLink(task.projectId, task.id),
  });

export const notifyStatus = (assigneeId: string | null, task: TaskRef, status: string, actor: Actor, viaAi?: boolean) =>
  notify([assigneeId], {
    type: "status",
    actor,
    projectId: task.projectId,
    taskId: task.id,
    message: `${actor.name} 把你負責的任務「${task.title}」改成「${statusLabel(status)}」${aiTag(viaAi)}`,
    link: taskLink(task.projectId, task.id),
  });

const excerptOf = (body: string) => {
  const plain = mentionsToPlain(body).replace(/\s+/g, " ").trim();
  return plain.slice(0, 60) + (plain.length > 60 ? "…" : "");
};

/** 被 @提及的人：收到「提到你」通知 */
export const notifyMentions = (ids: string[], task: TaskRef, body: string, actor: Actor) =>
  notify(ids, {
    type: "mention",
    actor,
    projectId: task.projectId,
    taskId: task.id,
    message: `${actor.name} 在任務「${task.title}」提到你：${excerptOf(body)}`,
    link: taskLink(task.projectId, task.id),
  });

/** 新留言：被提及的人收「提到你」，其他關注者收一般留言通知（每人只收一則） */
export async function notifyComment(task: TaskRef, body: string, actor: Actor) {
  const mentioned = mentionIds(body);
  const watchers = (await taskWatchers(task.id)).filter((id) => !id || !mentioned.includes(id));
  await notifyMentions(mentioned, task, body, actor);
  return notify(watchers, {
    type: "comment",
    actor,
    projectId: task.projectId,
    taskId: task.id,
    message: `${actor.name} 在任務「${task.title}」留言：${excerptOf(body)}`,
    link: taskLink(task.projectId, task.id),
  });
}

const ROLE: Record<string, string> = { owner: "擁有者", editor: "編輯者", viewer: "檢視者" };

export const notifyMember = (userId: string, project: { id: string; name: string }, role: string, actor: Actor, isNew: boolean) =>
  notify([userId], {
    type: isNew ? "member_added" : "role_changed",
    actor,
    projectId: project.id,
    message: isNew
      ? `${actor.name} 把你加入專案「${project.name}」（${ROLE[role] ?? role}）`
      : `${actor.name} 把你在專案「${project.name}」的角色改成${ROLE[role] ?? role}`,
    link: `/projects/${project.id}`,
  });

/**
 * 任務完成後：被它擋住的任務如果「所有前置任務都完成了」，通知負責人可以開始了。
 * 任務還沒開始（待辦）才通知；已經在做或做完的不用。
 */
export async function notifyUnblocked(doneTaskId: string, actor: Actor) {
  try {
    const waiting = await db.task.findMany({
      where: { blockedBy: { some: { blockerId: doneTaskId } }, status: "todo", assigneeId: { not: null } },
      select: { id: true, title: true, projectId: true, assigneeId: true, blockedBy: { select: { blocker: { select: { status: true } } } } },
    });
    for (const t of waiting) {
      if (t.blockedBy.some((b) => b.blocker.status !== "done")) continue;
      await notify([t.assigneeId], {
        type: "unblocked",
        actor,
        projectId: t.projectId,
        taskId: t.id,
        message: `你負責的任務「${t.title}」的前置任務都完成了，可以開始了`,
        link: taskLink(t.projectId, t.id),
      });
    }
  } catch (e) {
    console.error("[notify] 解除阻擋通知失敗", e);
  }
}

/** 關注任務的人（不含負責人，負責人已經收到「你負責的任務…」）在狀態變更時收到通知 */
export async function notifyWatchersStatus(task: TaskRef & { assigneeId: string | null }, status: string, actor: Actor, viaAi?: boolean) {
  const watchers = await db.taskWatch.findMany({ where: { taskId: task.id, userId: { not: task.assigneeId ?? "" } }, select: { userId: true } });
  return notify(watchers.map((w) => w.userId), {
    type: "status",
    actor,
    projectId: task.projectId,
    taskId: task.id,
    message: `${actor.name} 把你關注的任務「${task.title}」改成「${statusLabel(status)}」${aiTag(viaAi)}`,
    link: taskLink(task.projectId, task.id),
  });
}
