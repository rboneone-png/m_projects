import "server-only";
import { db } from "@/lib/db";

/** 只算目前仍是成員的專案的通知（被移出專案後，該專案的通知一併隱藏） */
const visible = (userId: string) => ({
  userId,
  project: { members: { some: { userId } } },
});

export async function listNotifications(userId: string, take = 50) {
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: visible(userId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      select: { id: true, type: true, actorName: true, message: true, link: true, readAt: true, createdAt: true },
    }),
    countUnread(userId),
  ]);
  return { items, unread };
}

export const countUnread = (userId: string) => db.notification.count({ where: { ...visible(userId), readAt: null } });

/** 標為已讀：ids 指定的，或 all=true 全部。只會動到自己的通知。 */
export async function markRead(userId: string, opts: { ids?: string[]; all?: boolean }) {
  if (!opts.all && !opts.ids?.length) return 0;
  const { count } = await db.notification.updateMany({
    where: { userId, readAt: null, ...(opts.all ? {} : { id: { in: opts.ids!.slice(0, 200) } }) },
    data: { readAt: new Date() },
  });
  return count;
}
