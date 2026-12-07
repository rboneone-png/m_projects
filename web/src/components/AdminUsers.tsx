"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Row = { id: string; name: string; email: string; jobFunction: string; admin: boolean; me: boolean };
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
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [csv, setCsv] = useState("");
  const [imp, setImp] = useState<{ created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean } | null>(null);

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

  const addUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const password = String(d.get("password") ?? "");
    const r = await call("/api/admin/users", "POST", { name: d.get("name"), email: d.get("email"), role: d.get("role"), jobFunction: d.get("jobFunction"), ...(password ? { password } : {}) });
    if (r) {
      form.reset();
      router.refresh();
    }
  };

  const setRole = async (u: Row, role: "admin" | "user") => {
    if (await call(`/api/admin/users/${u.id}`, "PATCH", { role })) router.refresh();
  };

  const saveEdit = async (e: React.FormEvent<HTMLFormElement>, u: Row) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    if (await call(`/api/admin/users/${u.id}`, "PATCH", { name: d.get("name"), email: d.get("email"), jobFunction: d.get("jobFunction") })) {
      setEditing(null);
      router.refresh();
    }
  };

  const remove = async (u: Row) => {
    if (!confirm(`確定要刪除 ${u.name}（${u.email}）？\n他的帳號、登入狀態與專案成員資格會被移除，無法復原；他留下的任務與留言會保留。`)) return;
    if (await call(`/api/admin/users/${u.id}`, "DELETE")) router.refresh();
  };

  const runImport = async (dryRun: boolean) => {
    const r = await call("/api/admin/users/import", "POST", { csv, dryRun });
    if (r) {
      setImp(r);
      if (!dryRun) {
        setCsv("");
        router.refresh();
      }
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
  const jobs = [...new Set(users.map((u) => u.jobFunction).filter(Boolean))].sort();
  return (
    <div className="space-y-4">
      <datalist id="job-options">{jobs.map((j) => <option key={j} value={j} />)}</datalist>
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

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="新增使用者">
        <h2 className="font-semibold">新增使用者</h2>
        <form onSubmit={addUser} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="space-y-1">
            <span className="block text-slate-500">姓名</span>
            <input name="name" required maxLength={100} aria-label="新帳號名稱" className={`${field} w-36`} />
          </label>
          <label className="min-w-48 flex-1 space-y-1">
            <span className="block text-slate-500">Email</span>
            <input name="email" type="email" required aria-label="新帳號信箱" className={`${field} w-full`} />
          </label>
          <label className="space-y-1">
            <span className="block text-slate-500">角色</span>
            <select name="role" aria-label="新使用者角色" defaultValue="user" className={field}>
              <option value="user">使用者</option>
              <option value="admin">管理者</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-slate-500">職能（可不填）</span>
            <input name="jobFunction" list="job-options" maxLength={40} aria-label="新帳號職能" className={`${field} w-36`} />
          </label>
          <label className="space-y-1">
            <span className="block text-slate-500">初始密碼（可不填）</span>
            <input name="password" type="password" minLength={8} autoComplete="new-password" aria-label="新使用者初始密碼" className={`${field} w-40`} />
          </label>
          <button disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">新增</button>
        </form>
        <p className="text-xs text-slate-500">沒填密碼的話，新增後在列表按「產生重設連結」傳給對方設定密碼。</p>
      </section>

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

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="匯入匯出">
        <h2 className="font-semibold">匯入／匯出使用者清單（CSV）</h2>
        <a href="/api/admin/users/export" download className="inline-block rounded border px-3 py-1.5 text-sm hover:bg-slate-50">⬇️ 匯出使用者清單</a>
        <p className="text-xs text-slate-500">
          匯入欄位：姓名、Email（必填）、角色（管理者／使用者）、職能（可不填；有這一欄但留空會清除該人的職能）。Email 已存在就更新姓名與角色，不存在就新增（沒有密碼，之後按「產生重設連結」交給對方）。不會刪除任何人。匯出檔可直接改完再匯入。
        </p>
        <input type="file" accept=".csv,.txt" aria-label="選擇使用者 CSV 檔" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="block text-sm" />
        <textarea aria-label="使用者 CSV 內容" value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} placeholder={"姓名,Email,角色,職能\n王小明,ming@example.com,使用者,機構設計"} className="w-full rounded border px-2 py-1 font-mono text-sm" />
        <div className="flex gap-2">
          <button type="button" disabled={busy || !csv.trim()} onClick={() => runImport(true)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">預覽</button>
          <button type="button" disabled={busy || !csv.trim()} onClick={() => runImport(false)} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">匯入</button>
        </div>
        {imp && (
          <div role="status" data-testid="user-import-result" className="text-sm">
            {imp.dryRun ? "預覽：" : "已匯入："}新增 {imp.created}、更新 {imp.updated}、略過 {imp.errors.length}
            {imp.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-700">{imp.errors.map((e, i) => <li key={i}>第 {e.row} 列：{e.message}</li>)}</ul>}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="使用者列表">
        <h2 className="font-semibold">所有使用者（{users.length}）</h2>
        <ul className="divide-y text-sm">
          {users.map((u) => (
            <li key={u.id} data-testid="user" className="flex flex-wrap items-center gap-3 py-2">
              {editing === u.id ? (
                <form onSubmit={(e) => saveEdit(e, u)} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input name="name" required maxLength={100} defaultValue={u.name} aria-label={`${u.name} 的名稱`} className={`${field} w-36`} />
                  <input name="email" type="email" required defaultValue={u.email} aria-label={`${u.name} 的信箱`} className={`${field} min-w-48 flex-1`} />
                  <input name="jobFunction" list="job-options" maxLength={40} defaultValue={u.jobFunction} placeholder="職能" aria-label={`${u.name} 的職能`} className={`${field} w-32`} />
                  <button disabled={busy} className="rounded bg-slate-900 px-3 py-1.5 text-xs text-white disabled:opacity-50">儲存</button>
                  <button type="button" onClick={() => setEditing(null)} className="text-xs text-slate-500 hover:text-slate-900">取消</button>
                </form>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {u.name} {u.me && <span className="text-xs font-normal text-slate-500">（你）</span>}
                    {u.jobFunction && <span data-testid="job" className="ml-1 rounded bg-blue-50 px-1.5 text-xs font-normal text-blue-700">{u.jobFunction}</span>}
                  </div>
                  <div className="truncate text-xs text-slate-500" title={u.email}>{u.email}</div>
                </div>
              )}
              <select
                value={u.admin ? "admin" : "user"}
                onChange={(e) => setRole(u, e.target.value as "admin" | "user")}
                disabled={busy || u.me}
                title={u.me ? "不能變更自己的角色" : "設定角色"}
                aria-label={`${u.name} 的角色`}
                className="rounded border bg-white px-2 py-1 text-xs disabled:opacity-60"
              >
                <option value="user">使用者</option>
                <option value="admin">管理者</option>
              </select>
              {editing !== u.id && (
                <button onClick={() => setEditing(u.id)} disabled={busy} aria-label={`編輯 ${u.name}`} className="whitespace-nowrap rounded border px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50">編輯</button>
              )}
              <button
                onClick={() => reset(u)}
                disabled={busy}
                aria-label={`幫 ${u.name} 產生重設連結`}
                className="whitespace-nowrap rounded border px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50"
              >
                產生重設連結
              </button>
              {!u.me && (
                <button onClick={() => remove(u)} disabled={busy} aria-label={`刪除 ${u.name}`} className="whitespace-nowrap rounded border border-red-300 px-3 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50">刪除</button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
