"use client";
import { useState } from "react";

type Row = { id: string; name: string; email: string; admin: boolean; me: boolean };
type Issued = { link: string; expiresAt: string; name: string; email: string; kind: "invite" | "reset" };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** 管理者：邀請新使用者、幫人重設密碼（產生連結自己傳給對方）、開關自行註冊 */
export default function AdminUsers({ users, registrationOpen }: { users: Row[]; registrationOpen: boolean }) {
  const [open, setOpen] = useState(registrationOpen);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const call = async (url: string, method: string, body?: object) => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "發生錯誤");
        return null;
      }
      return json;
    } catch {
      setError("網路錯誤，請再試一次");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (next: boolean) => {
    setOpen(next);
    if (!(await call("/api/admin/registration", "PATCH", { open: next }))) setOpen(!next);
  };

  const invite = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const r = await call("/api/admin/invites", "POST", { name: data.get("name"), email: data.get("email") });
    if (r) {
      setIssued({ ...r, kind: "invite" });
      setCopied(false);
      form.reset();
    }
  };

  const reset = async (u: Row) => {
    const r = await call(`/api/admin/users/${u.id}/reset-link`, "POST");
    if (r) {
      setIssued({ ...r, kind: "reset" });
      setCopied(false);
    }
  };

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.link);
      setCopied(true);
    } catch {
      setError("無法自動複製，請長按連結選取後手動複製");
    }
  };

  const field = "rounded border bg-white px-3 py-2 text-sm";
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">👥 使用者與邀請</h1>
      <p className="text-sm text-slate-500">
        新使用者由你邀請：產生一條一次性連結，用 LINE 等方式傳給對方，對方點開後設定密碼就能使用。不需要寄信。
      </p>
      {error && <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</div>}

      {issued && (
        <section className="space-y-2 rounded-lg border border-green-300 bg-green-50 p-4" aria-label="產生的連結" data-testid="issued">
          <p className="text-sm font-medium">
            {issued.kind === "invite" ? `已邀請 ${issued.name}（${issued.email}）` : `已為 ${issued.name}（${issued.email}）產生重設密碼連結`}
          </p>
          <p className="text-sm text-slate-600">
            把下面的連結傳給對方，{fmt(issued.expiresAt)} 前有效、只能使用一次。{issued.kind === "reset" && "對方設定新密碼後，其他裝置會自動登出。"}
          </p>
          <input readOnly aria-label="連結" value={issued.link} onFocus={(e) => e.currentTarget.select()} className={`${field} w-full font-mono text-xs`} />
          <div className="flex items-center gap-3">
            <button onClick={copy} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white">📋 複製連結</button>
            {copied && <span role="status" className="text-sm text-green-700">已複製</span>}
            <button onClick={() => setIssued(null)} className="ml-auto text-sm text-slate-500 hover:text-slate-900">關閉</button>
          </div>
          <p className="text-xs text-slate-500">連結只會顯示這一次，關掉後要重新產生；重新產生會讓舊連結失效。</p>
        </section>
      )}

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="邀請新使用者">
        <h2 className="font-semibold">邀請新使用者</h2>
        <form onSubmit={invite} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="space-y-1">
            <span className="block text-slate-500">姓名</span>
            <input name="name" required maxLength={100} aria-label="姓名" className={`${field} w-40`} />
          </label>
          <label className="min-w-52 flex-1 space-y-1">
            <span className="block text-slate-500">Email（登入用，不會寄信）</span>
            <input name="email" type="email" required aria-label="Email" className={`${field} w-full`} />
          </label>
          <button disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">產生邀請連結</button>
        </form>
      </section>

      <section className="space-y-2 rounded-lg border bg-white p-4" aria-label="註冊設定">
        <h2 className="font-semibold">自行註冊</h2>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={open} onChange={(e) => toggle(e.target.checked)} className="mt-1" />
          <span>
            開放任何人自行註冊（Email 註冊與 Google 登入建立新帳號）
            <span className="block text-xs text-slate-500">
              註冊需要網站能寄驗證信。寄信不通時請取消勾選，改用上面的邀請連結；已有帳號的人不受影響。
            </span>
          </span>
        </label>
      </section>

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="使用者列表">
        <h2 className="font-semibold">所有使用者（{users.length}）</h2>
        <ul className="divide-y text-sm">
          {users.map((u) => (
            <li key={u.id} data-testid="user" className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {u.name} {u.admin && <span className="rounded bg-slate-100 px-1.5 text-xs font-normal text-slate-600">管理者</span>}
                </div>
                <div className="truncate text-xs text-slate-500" title={u.email}>{u.email}</div>
              </div>
              <button
                onClick={() => reset(u)}
                disabled={busy}
                aria-label={`幫 ${u.name} 產生重設連結`}
                className="whitespace-nowrap rounded border px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50"
              >
                產生重設連結
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
