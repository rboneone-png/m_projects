"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import LocalTime from "./LocalTime";

type Item = { id: string; type: string; message: string; link: string; read: boolean; createdAt: string };

const ICON: Record<string, string> = { unblocked: "🔓", assigned: "👤", status: "🔄", comment: "💬", member_added: "➕", role_changed: "🔑", mention: "📣", due_soon: "⏰", overdue: "⚠️", report: "📊", risk: "🚨" };

const TYPE_LABEL: Record<string, string> = { unblocked: "解除阻塞", assigned: "指派", status: "狀態變更", comment: "留言", member_added: "加入成員", role_changed: "角色變更", mention: "提及", due_soon: "即將到期", overdue: "逾期", report: "週報", risk: "風險" };

export default function NotificationList({ items: initial, unread: initialUnread }: { items: Item[]; unread: number }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [type, setType] = useState("");
  const shown = items.filter((n) => (!onlyUnread || !n.read) && (!type || n.type === type));
  const types = [...new Set(items.map((n) => n.type))];

  const clearRead = async () => {
    const res = await fetch("/api/notifications", { method: "DELETE" });
    if (res.ok) { setItems((xs) => xs.filter((x) => !x.read)); router.refresh(); }
  };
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

      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} /> 只看未讀</label>
          {items.some((n) => n.read) && <button type="button" onClick={clearRead} className="rounded border bg-white px-2 py-1 text-slate-600 hover:bg-slate-50">清除已讀</button>}
          <select aria-label="通知類型" value={type} onChange={(e) => setType(e.target.value)} className="rounded border bg-white px-2 py-1">
            <option value="">全部類型</option>
            {types.map((t) => <option key={t} value={t}>{ICON[t] ?? "🔔"} {TYPE_LABEL[t] ?? t}</option>)}
          </select>
        </div>
      )}
      {items.length === 0 ? (
        <p className="rounded-lg border bg-white p-6 text-center text-slate-500">目前沒有通知</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-white">
          {shown.length === 0 && <li className="px-4 py-6 text-center text-slate-400">沒有符合的通知</li>}
          {shown.map((n) => (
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
