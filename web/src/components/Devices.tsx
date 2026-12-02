"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import LocalTime from "./LocalTime";

type Item = { id: string; device: string; createdAt: string; current: boolean };

/** 登入中的裝置：可以逐一登出，或一次登出其他所有裝置（手機遺失、借用別人電腦後很有用） */
export default function Devices({ initial }: { initial: Item[] }) {
  const [items, setItems] = useState(initial);
  const [error, setError] = useState("");
  const router = useRouter();

  async function revoke(id: string | null) {
    setError("");
    const r = await fetch(id ? `/api/account/sessions/${id}` : "/api/account/sessions", { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return setError((await r?.json().catch(() => ({})))?.error ?? "操作失敗，請再試一次");
    setItems((cur) => cur.filter((s) => (id ? s.id !== id : s.current)));
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="登入中的裝置">
      <h2 className="text-lg font-semibold">登入中的裝置</h2>
      <p className="text-sm text-slate-600">看到不認得的裝置，或手機遺失了，就把它登出。改密碼時也會自動登出其他裝置。</p>
      <ul className="divide-y text-sm">
        {items.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 py-2" data-testid="device">
            <span>
              {s.device}
              {s.current && <span className="ml-2 rounded bg-green-100 px-1.5 text-xs text-green-800">目前這個</span>}
              <span className="block text-xs text-slate-400">登入時間 <LocalTime iso={s.createdAt} /></span>
            </span>
            {!s.current && <button onClick={() => revoke(s.id)} aria-label={`登出 ${s.device}`} className="shrink-0 rounded border px-2 py-1 text-xs hover:bg-slate-50">登出</button>}
          </li>
        ))}
      </ul>
      {items.length > 1 && <button onClick={() => revoke(null)} className="rounded border px-3 py-1 text-sm hover:bg-slate-50">登出其他所有裝置</button>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
