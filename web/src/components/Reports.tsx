"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Markdown from "./Markdown";
import LocalTime from "./LocalTime";

type Stats = {
  total: number;
  open: number;
  completedThisWeek: number;
  createdThisWeek: number;
  overdue: number;
  dueSoon: number;
  members: { name: string; open: number; overdue: number; completedThisWeek: number }[];
};
type Report = { id: string; content: string; stats: Stats; createdAt: string; createdBy: string | null; auto: boolean };

function StatTiles({ s }: { s: Stats }) {
  const tiles = [
    { label: "本週完成", value: s.completedThisWeek },
    { label: "本週新增", value: s.createdThisWeek },
    { label: "未完成", value: s.open },
    { label: "已逾期", value: s.overdue, warn: s.overdue > 0 },
    { label: "7 天內到期", value: s.dueSoon },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {tiles.map((t) => (
        <div key={t.label} className="rounded border bg-slate-50 px-3 py-2" data-testid="stat">
          <div className="text-xs text-slate-500">{t.label}</div>
          <div className={`text-xl font-semibold tabular-nums ${t.warn ? "text-red-600" : ""}`}>{t.value}</div>
        </div>
      ))}
    </div>
  );
}

function MemberTable({ s }: { s: Stats }) {
  const rows = s.members.filter((m) => m.open || m.overdue || m.completedThisWeek);
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1 font-normal">成員</th>
            <th className="py-1 text-right font-normal">未完成</th>
            <th className="py-1 text-right font-normal">逾期</th>
            <th className="py-1 text-right font-normal">本週完成</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((m) => (
            <tr key={m.name} className="border-t">
              <td className="py-1">{m.name}</td>
              <td className="py-1 text-right">{m.open}</td>
              <td className={`py-1 text-right ${m.overdue ? "text-red-600" : ""}`}>{m.overdue}</td>
              <td className="py-1 text-right">{m.completedThisWeek}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Reports({
  project,
  reports,
  canGenerate,
  isOwner,
  schedule,
}: {
  project: { id: string; name: string; weeklyReport: boolean };
  reports: Report[];
  canGenerate: boolean;
  isOwner: boolean;
  schedule: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(reports[0]?.id ?? null);
  const [copied, setCopied] = useState<string | null>(null);
  const [weekly, setWeekly] = useState(project.weeklyReport);

  // 從通知點進來（網址 #週報ID）時展開那一份
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && reports.some((r) => r.id === id)) {
      setOpenId(id);
      document.getElementById(id)?.scrollIntoView();
    }
    // 只在第一次載入時處理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleWeekly = async (on: boolean) => {
    setWeekly(on);
    setError("");
    const res = await fetch(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ weeklyReport: on }) });
    if (!res.ok) {
      setWeekly(!on);
      setError((await res.json().catch(() => ({}))).error ?? "設定失敗");
    }
  };

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/projects/${project.id}/reports`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setError(body.error ?? "產生失敗");
      setOpenId(body.id);
      router.refresh();
    } catch {
      setError("網路錯誤，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (r: Report) => {
    try {
      await navigator.clipboard.writeText(r.content);
      setCopied(r.id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("無法複製，請手動選取文字");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="text-sm text-slate-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">📊 專案週報</h1>
        {canGenerate && (
          <button onClick={generate} disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
            {busy ? "AI 撰寫中…（約需 10–60 秒）" : "產生本週週報"}
          </button>
        )}
      </div>
      <p className="text-sm text-slate-500">統計最近 7 天。數字由系統計算，文字由 AI 根據任務資料撰寫，請自行確認後再轉發。</p>
      <div className="rounded-lg border bg-white px-4 py-3 text-sm">
        {isOwner ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={weekly} onChange={(e) => toggleWeekly(e.target.checked)} />
            自動週報：{schedule}自動產生，並通知所有成員
          </label>
        ) : (
          <span className="text-slate-500" data-testid="weekly-status">
            自動週報：{weekly ? `已開啟（${schedule}）` : "未開啟（由專案擁有者設定）"}
          </span>
        )}
      </div>
      {error && <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}

      {reports.length === 0 && (
        <p className="rounded-lg border bg-white p-6 text-center text-slate-500">
          {canGenerate ? "還沒有週報，按右上角產生第一份。" : "還沒有週報。"}
        </p>
      )}

      <ul className="space-y-3">
        {reports.map((r) => {
          const open = openId === r.id;
          return (
            <li key={r.id} id={r.id} className="rounded-lg border bg-white" data-testid="report">
              <button onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left">
                <span className="font-medium">
                  <LocalTime iso={r.createdAt} />
                </span>
                <span className="text-sm text-slate-500">{r.auto ? "🕘 自動產生" : r.createdBy ? `由 ${r.createdBy} 產生` : ""}</span>
                <span className="ml-auto text-sm text-slate-500">
                  完成 {r.stats.completedThisWeek} · 逾期 {r.stats.overdue} {open ? "▲" : "▼"}
                </span>
              </button>
              {open && (
                <div className="space-y-4 border-t px-4 py-4">
                  <StatTiles s={r.stats} />
                  <MemberTable s={r.stats} />
                  <Markdown>{r.content}</Markdown>
                  <button onClick={() => copy(r)} className="text-sm text-slate-500 hover:text-slate-900">
                    {copied === r.id ? "✓ 已複製" : "📋 複製 Markdown"}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
