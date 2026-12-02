"use client";
import { useState } from "react";
import LocalTime from "./LocalTime";
import type { SystemStatus } from "@/lib/systemStatus";

const mb = (b: number | null) => (b == null ? "—" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const dur = (s: number) => (s < 3600 ? `${Math.floor(s / 60)} 分鐘` : s < 86400 ? `${Math.floor(s / 3600)} 小時` : `${Math.floor(s / 86400)} 天`);

function Row({ label, children, ok }: { label: string; children: React.ReactNode; ok?: boolean | null }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 border-t py-1.5 text-sm first:border-t-0">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">
        {ok === true && <span aria-label="正常" className="mr-1 text-green-600">●</span>}
        {ok === false && <span aria-label="需要注意" className="mr-1 text-amber-600">●</span>}
        {children}
      </dd>
    </div>
  );
}
const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-lg border bg-white p-4" aria-label={title}>
    <h2 className="mb-1 font-semibold">{title}</h2>
    <dl>{children}</dl>
  </section>
);
const Time = ({ iso }: { iso: string | null }) => (iso ? <LocalTime iso={iso} /> : <span className="text-slate-400">還沒有紀錄</span>);

/** 系統狀態：給管理者診斷「信寄不出去」「提醒沒發」「硬碟快滿了」 */
export default function AdminStatus({ s }: { s: SystemStatus }) {
  const [mail, setMail] = useState("");
  const [busy, setBusy] = useState(false);

  async function testMail() {
    setBusy(true);
    setMail("傳送中…");
    try {
      const res = await fetch("/api/admin/status/test-mail", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      setMail(!res.ok ? `✗ ${json.error ?? "失敗"}` : json.ok ? "✓ 已寄出，請到你的信箱確認（含垃圾信）" : `✗ ${json.error}`);
    } catch {
      setMail("✗ 網路錯誤");
    } finally {
      setBusy(false);
    }
  }

  const schedOk = s.scheduler.last ? Date.now() - new Date(s.scheduler.last.at).getTime() < Math.max((s.scheduler.builtin ?? 60) * 3, 180) * 60_000 : false;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">系統狀態</h1>
      <p className="text-sm text-slate-500">只顯示「有沒有設定」與非機密的資訊；金鑰與密碼不會出現在這裡。</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="資料與儲存">
          <Row label="使用者／專案／任務">{s.counts.users} ／ {s.counts.projects} ／ {s.counts.tasks}</Row>
          <Row label="資料庫大小">{mb(s.storage.dbBytes)}</Row>
          <Row label="附件">{s.counts.attachments} 個，{mb(s.storage.attachmentBytes)}</Row>
          <Row label="附件資料夾實際大小">{mb(s.storage.uploadsDirBytes)}{s.storage.uploadsTruncated && "（檔案太多，只統計一部分）"}</Row>
        </Card>

        <Card title="排程">
          <Row label="內建排程" ok={s.scheduler.builtin !== null || s.scheduler.cron}>
            {s.scheduler.builtin !== null ? `每 ${s.scheduler.builtin} 分鐘` : "未啟用"}{s.scheduler.cron ? "；外部 cron 端點已啟用" : ""}
          </Row>
          <Row label="最近一次執行" ok={schedOk}>
            <span data-testid="scheduler-last"><Time iso={s.scheduler.last?.at ?? null} />{s.scheduler.last && `（${s.scheduler.last.source === "cron" ? "外部 cron" : "內建"}）`}</span>
          </Row>
          <Row label="最近發出的到期提醒"><Time iso={s.scheduler.lastDueReminder} /></Row>
          <Row label="自動週報">{s.scheduler.weekly}，最近：<Time iso={s.scheduler.lastWeeklyReport} /></Row>
          <Row label="每日風險提醒">最近：<Time iso={s.scheduler.lastRisk} /></Row>
          <Row label="時區">{s.timezone}</Row>
        </Card>

        <Card title="寄信">
          <Row label="SMTP" ok={!!s.mail.smtpHost}>{s.mail.smtpHost ?? "未設定（不會寄出任何信，站內通知與邀請連結不受影響）"}</Row>
          <Row label="寄件人">{s.mail.from ? "已設定 MAIL_FROM" : "未設定（用預設）"}</Row>
          <Row label="網站網址" ok={!!s.appHost}>{s.appHost ?? "未設定 APP_URL（信件與通知裡的連結會不正確）"}</Row>
          <div className="space-y-1 border-t pt-2 text-sm">
            <button onClick={testMail} disabled={busy} className="rounded border px-3 py-1 hover:bg-slate-50 disabled:opacity-50">寄一封測試信給我</button>
            {mail && <p role="status" data-testid="mail-result" className="text-xs">{mail}</p>}
          </div>
        </Card>

        <Card title="AI 與外部通知">
          <Row label="Claude API 金鑰" ok={s.ai.keyConfigured}>{s.ai.keyConfigured ? "已設定" : "未設定（AI 功能無法使用）"}</Row>
          <Row label="模型">{s.ai.model}</Row>
          <Row label="今天的 AI 用量">{s.ai.todayRequests} 次（{s.ai.todayUsers} 人）；預設{s.ai.defaultAccess === "allowed" ? "開放" : "禁用"}，每人每天 {s.ai.defaultLimit || "不限"}</Row>
          <Row label="外部通知管道">{s.channels.enabled} 個啟用{s.channels.disabled > 0 && `，${s.channels.disabled} 個已自動停用`}</Row>
          <Row label="開放自行註冊">{s.registrationOpen ? "是" : "否（只能用邀請連結）"}</Row>
        </Card>
      </div>
      <p className="text-xs text-slate-400">伺服器已執行 {dur(s.uptimeSeconds)} · Node {s.node}</p>
    </div>
  );
}
