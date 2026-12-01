import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listNotifications } from "@/lib/notificationQueries";
import NotificationList from "@/components/NotificationList";

export const dynamic = "force-dynamic";
export const metadata = { title: "通知" };

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/notifications");
  const { items, unread } = await listNotifications(user.id);
  return (
    <NotificationList
      unread={unread}
      items={items.map((n) => ({ ...n, createdAt: n.createdAt.toISOString(), read: !!n.readAt }))}
    />
  );
}
