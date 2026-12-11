"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { id: string; name: string; used: number };

/** 設定：產業清單。管理者可新增、刪除；其他人唯讀 */
export default function IndustrySettings({ rows, canEdit }: { rows: Row[]; canEdit: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const run = async (req: Promise<Response>) => {
    setError("");
    const res = await req;
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "發生錯誤");
    router.refresh();
    return true;
  };
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="產業" data-testid="industry-settings">
      <h2 className="font-semibold">產業</h2>
      <p className="text-sm text-slate-500">建立專案時的「產業」下拉選單就用這份清單。{canEdit ? "刪除產業不會改動已經選了它的專案。" : "只有管理者可以新增或刪除。"}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <ul className="divide-y text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 py-2" data-industry={r.name}>
            <span>{r.name} <span className="text-xs text-slate-400">· {r.used} 個專案</span></span>
            {canEdit && <button type="button" onClick={() => run(fetch(`/api/industries/${r.id}`, { method: "DELETE" }))} className="text-red-600 hover:underline" aria-label={`刪除產業 ${r.name}`}>刪除</button>}
          </li>
        ))}
        {rows.length === 0 && <li className="py-3 text-slate-400">還沒有產業</li>}
      </ul>
      {canEdit && (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            if (await run(fetch("/api/industries", { method: "POST", body: JSON.stringify({ name }) }))) setName("");
          }}
        >
          <input aria-label="新增產業名稱" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="新增產業，例如：汽車、醫療" className="min-w-0 flex-1 rounded border px-3 py-2 text-sm" />
          <button className="shrink-0 rounded bg-slate-900 px-4 py-2 text-sm text-white">新增</button>
        </form>
      )}
    </section>
  );
}
