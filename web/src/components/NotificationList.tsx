"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import LocalTime from "./LocalTime";

type Item = { id: string; type: string; message: string; link: string; read: boolean; createdAt: string };

const ICON: Record<string, string> = { unblocked: "🔓", assigned: "👤", status: "🔄", comment: "💬", member_added: "➕", role_changed: "🔑", mention: "📣", due_soon: "⏰", overdue: "⚠️", report: "📊", risk: "🚨" };

export default function NotificationList({ items: initial, unread: initialUnread }: { items: Item[]; unread: number }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);

  const markRead = async (body: object) => {
    const res = await fetch("/api/notifications/read", { method: "POST", body: JSON.stringify(body) });
    if (res.ok) setUnread((await res.json()).unread);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          通知 {unread > 0 && <span className="text-base font-normal text-slate-500">{unread} 則未讀</span>}
        </h1>
        {unread > 0 && (
          <button
            onClick={async () => {
              await markRead({ all: true });
              setItems((xs) => xs.map((x) => ({ ...x, read: true })));
              router.refresh(); // 更新右上角鈴鐺
            }}
            className="text-sm text-slate-500 hover:text-slate-900"
          >
            全部標為已讀
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border bg-white p-6 text-center text-slate-500">目前沒有通知</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-white">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.link}
                data-testid="notification"
                data-read={n.read ? "true" : "false"}
                onClick={() => {
                  if (!n.read) void markRead({ ids: [n.id] });
                }}
                className={`flex gap-3 px-4 py-3 hover:bg-slate-50 ${n.read ? "text-slate-500" : ""}`}
              >
                <span aria-hidden>{ICON[n.type] ?? "🔔"}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block break-words ${n.read ? "" : "font-medium"}`}>{n.message}</span>
                  <LocalTime iso={n.createdAt} />
                </span>
                {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="未讀" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
