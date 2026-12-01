import "server-only";
import { db } from "@/lib/db";
import { PermissionError, requireRole } from "@/lib/permissions";
import type { ChatMessage } from "@/lib/agent/agent";
import { MESSAGE_ORDER, summaryMessage } from "@/lib/agent/summary";

/** 送給模型的歷史訊息上限，避免長對話越聊越貴 */
const HISTORY_LIMIT = 40;

/** 取得自己的對話，並確認仍有該專案的檢視權限。別人的對話一律當作不存在。 */
export async function getOwnConversation(userId: string, id: string) {
  const c = await db.conversation.findUnique({ where: { id } });
  if (!c || c.userId !== userId) throw new PermissionError("找不到對話", 404);
  await requireRole(userId, c.projectId, "viewer");
  return c;
}

export async function listConversations(userId: string, projectId: string) {
  await requireRole(userId, projectId, "viewer");
  return db.conversation.findMany({
    where: { userId, projectId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, updatedAt: true },
    take: 50,
  });
}

export async function createConversation(userId: string, projectId: string, firstMessage: string) {
  const title = firstMessage.replace(/\s+/g, " ").trim().slice(0, 30) || "新對話";
  return db.conversation.create({ data: { userId, projectId, title } });
}

export async function addMessage(conversationId: string, role: "user" | "assistant", content: string) {
  const [m] = await db.$transaction([
    db.message.create({ data: { conversationId, role, content } }),
    db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
  ]);
  return m;
}

/**
 * 組出要送給模型的歷史：摘要（若有）＋尚未摘要的訊息。
 * 正常情況下尚未摘要的訊息會被自動摘要控制在幾十則內；HISTORY_LIMIT 是摘要失敗時的保底上限。
 */
export async function loadHistory(conversationId: string): Promise<ChatMessage[]> {
  const c = await db.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { summary: true, summarizedCount: true },
  });
  const rows = await db.message.findMany({
    where: { conversationId },
    orderBy: MESSAGE_ORDER,
    skip: c.summarizedCount,
    select: { role: true, content: true },
  });
  const msgs = rows
    .slice(-HISTORY_LIMIT)
    .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim()) as ChatMessage[];
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  return c.summary ? [summaryMessage(c.summary), ...msgs] : msgs;
}

/** 給前端顯示：訊息＋該則 AI 回覆提出的動作（含目前狀態） */
export async function getConversationDetail(userId: string, id: string) {
  const c = await getOwnConversation(userId, id);
  const messages = await db.message.findMany({
    where: { conversationId: id },
    orderBy: MESSAGE_ORDER,
    include: { actions: { select: { id: true, summary: true, status: true }, orderBy: { createdAt: "asc" } } },
  });
  return {
    id: c.id,
    title: c.title,
    projectId: c.projectId,
    summary: c.summary,
    summarizedCount: c.summarizedCount,
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      content: m.content,
      proposals: m.actions,
    })),
  };
}
