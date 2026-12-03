"use client";
import { useState } from "react";

export type UnmetInfo = { list: { text: string; tag: string }[]; rec: number };

/** 關卡未通過：列出缺少的項目；可「開啟確認表」或寫明原因強制放行（會記錄） */
export default function GateDialog({
  title,
  intro,
  unmet,
  busy,
  onCancel,
  onOpen,
  onForce,
}: {
  title?: string;
  intro: string;
  unmet: UnmetInfo;
  busy?: boolean;
  onCancel: () => void;
  onOpen?: () => void;
  onForce: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/50 p-4" role="presentation">
      <div role="alertdialog" aria-label="關卡未通過" className="my-auto w-full max-w-md space-y-3 rounded-lg bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold">{title ?? "關卡尚未通過"}</h2>
        <p className="text-sm">{intro}，還有 {unmet.list.length} 項必要確認或簽核未完成：</p>
        <ul data-testid="unmet-list" className="max-h-60 list-disc space-y-1 overflow-auto pl-5 text-sm">
          {unmet.list.map((u, i) => (
            <li key={i}>{u.text} <span className="text-xs text-slate-500">（{u.tag}）</span></li>
          ))}
        </ul>
        {unmet.rec > 0 && <p className="text-xs text-slate-500">另有 {unmet.rec} 項「建議」項目未完成，不影響放行。</p>}
        <label className="block text-sm">
          <span className="text-xs text-slate-500">若仍要放行，請寫明原因（會記錄在專案紀錄）</span>
          <input aria-label="放行原因" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="例如：客戶同意先打樣，圖面稍後補" className="mt-1 w-full rounded border px-2 py-1.5" />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded border px-3 py-1.5 text-sm">先不移動</button>
          {onOpen && <button type="button" onClick={onOpen} className="rounded border px-3 py-1.5 text-sm">開啟確認表</button>}
          <button type="button" disabled={busy || !reason.trim()} onClick={() => onForce(reason.trim())} className="rounded border border-red-600 px-3 py-1.5 text-sm text-red-700 disabled:opacity-50">仍要放行</button>
        </div>
      </div>
    </div>
  );
}
