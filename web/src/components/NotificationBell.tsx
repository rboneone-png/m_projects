"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/** 右上角鈴鐺：顯示未讀數；每分鐘、切回視窗、換頁時更新 */
export default function NotificationBell({ initial }: { initial: number }) {
  const [unread, setUnread] = useState(initial);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?count=1");
      if (res.ok) setUnread((await res.json()).unread);
    } catch {
      // 網路暫時失敗就維持原本的數字
    }
  }, []);

  // 伺服器重新渲染（router.refresh）時，用新的數字
  useEffect(() => setUnread(initial), [initial]);
  useEffect(() => {
    void refresh();
  }, [pathname, refresh]);
  useEffect(() => {
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  return (
    <Link
      href="/notifications"
      className="relative text-lg leading-none md:w-fit"
      aria-label={unread ? `通知（${unread} 則未讀）` : "通知"}
      title="通知"
    >
      🔔<span className="hidden text-sm md:inline"> 通知</span>
      {unread > 0 && (
        <span className="absolute -right-2 -top-2 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
