"use client";
import { useState } from "react";

/** 通知偏好：勾選＝要收到。被指派、被提到、加入專案、角色變更一律會通知，不能關 */
export default function NotifyPrefs({ types, initialMuted }: { types: Record<string, string>; initialMuted: string[] }) {
  const [muted, setMuted] = useState(initialMuted);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function toggle(type: string) {
    const next = muted.includes(type) ? muted.filter((t) => t !== type) : [...muted, type];
    setError("");
    setSaved(false);
    const prev = muted;
    setMuted(next); // 先更新畫面，失敗再還原
    const r = await fetch("/api/account/notify-prefs", { method: "PUT", body: JSON.stringify({ muted: next }) }).catch(() => null);
    if (!r?.ok) {
      setMuted(prev);
      return setError("儲存失敗，請再試一次");
    }
    setSaved(true);
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="通知偏好">
      <h2 className="text-lg font-semibold">通知偏好</h2>
      <p className="text-sm text-slate-600">取消勾選就不會再收到那一類通知（站內、Email、Discord／Slack／LINE 都不發）。被指派、被 @ 提到、加入專案、角色變更一定會通知。</p>
      <ul className="space-y-1 text-sm">
        {Object.entries(types).map(([type, label]) => (
          <li key={type}>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!muted.includes(type)} onChange={() => toggle(type)} />
              {label}
            </label>
          </li>
        ))}
      </ul>
      {saved && <p role="status" className="text-sm text-green-700">已儲存</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
