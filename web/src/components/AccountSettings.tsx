"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

type User = { id: string; name: string; email: string };
type Result = { ok?: string; error?: string };

/** 送出表單到 API，回傳成功訊息或錯誤 */
async function submit(url: string, method: string, body: object): Promise<Result> {
  const res = await fetch(url, { method, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: data.message ?? "已儲存" } : { error: data.error ?? "發生錯誤" };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border bg-white p-5">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function useForm(handler: (f: FormData, form: HTMLFormElement) => Promise<Result>) {
  const [result, setResult] = useState<Result>({});
  const [loading, setLoading] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setLoading(true);
    setResult({});
    const r = await handler(new FormData(form), form);
    setLoading(false);
    setResult(r);
    if (r.ok) form.reset();
  };
  const message = result.error ? (
    <p className="text-sm text-red-600">{result.error}</p>
  ) : result.ok ? (
    <p className="text-sm text-emerald-700">{result.ok}</p>
  ) : null;
  return { onSubmit, loading, message };
}

const input = "w-full rounded border px-3 py-2";
const button = "rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50";

const GOOGLE_STATUS: Record<string, { ok?: string; error?: string }> = {
  linked: { ok: "已連結 Google 帳號，之後可以用 Google 登入。" },
  linked_elsewhere: { error: "這個 Google 帳號已連結到其他帳號。" },
  already_linked: { error: "你已經連結了另一個 Google 帳號，請先取消連結。" },
  cancelled: { error: "已取消連結。" },
  unverified: { error: "這個 Google 帳號的 Email 尚未驗證。" },
  failed: { error: "連結 Google 失敗，請再試一次。" },
  not_configured: { error: "尚未設定 Google 登入。" },
};

/** 沒有密碼（只用 Google 登入）時，引導用「忘記密碼」寄信設定 */
function NoPasswordNote({ email, action }: { email: string; action: string }) {
  return (
    <p className="text-sm text-slate-600">
      你目前用 Google 登入，還沒有密碼。{action}前請先到{" "}
      <a href={`/forgot`} className="underline">忘記密碼</a> 寄信到 {email} 設定密碼。
    </p>
  );
}

export default function AccountSettings({
  user,
  hasPassword,
  google,
  googleEnabled,
  googleStatus,
  emailNotifications,
}: {
  user: User;
  hasPassword: boolean;
  google: { email: string } | null;
  googleEnabled: boolean;
  googleStatus: string | null;
  emailNotifications: boolean;
}) {
  const router = useRouter();
  const status = googleStatus ? GOOGLE_STATUS[googleStatus] : undefined;

  const profile = useForm(async (f) => {
    const r = await submit("/api/account", "PATCH", { name: f.get("name") });
    if (r.ok) router.refresh(); // 更新右上角的名字
    return r;
  });

  const password = useForm(async (f) => {
    if (f.get("newPassword") !== f.get("confirm")) return { error: "兩次輸入的新密碼不一致" };
    return submit("/api/account/password", "POST", {
      currentPassword: f.get("currentPassword"),
      newPassword: f.get("newPassword"),
    });
  });

  const unlink = useForm(async (f) => {
    const r = await submit("/api/account/google", "DELETE", { currentPassword: f.get("currentPassword") });
    if (r.ok) router.refresh();
    return r;
  });

  const email = useForm(async (f) =>
    submit("/api/account/email", "POST", { newEmail: f.get("newEmail"), currentPassword: f.get("currentPassword") }),
  );

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="text-2xl font-bold">帳號設定</h1>

      <Section title="個人資料">
        <form onSubmit={profile.onSubmit} className="space-y-3">
          <input name="name" required maxLength={100} defaultValue={user.name} aria-label="姓名" className={input} />
          {profile.message}
          <button disabled={profile.loading} className={button}>儲存</button>
        </form>
      </Section>

      <Section title="通知">
        <EmailNotificationToggle initial={emailNotifications} />
      </Section>

      <Section title="修改密碼">
        {!hasPassword ? <NoPasswordNote email={user.email} action="修改密碼" /> : (
        <form onSubmit={password.onSubmit} className="space-y-3">
          <input type="hidden" name="username" value={user.email} autoComplete="username" readOnly />
          <input name="currentPassword" type="password" required placeholder="目前密碼" autoComplete="current-password" className={input} />
          <input name="newPassword" type="password" required minLength={8} maxLength={200} placeholder="新密碼（至少 8 字元）" autoComplete="new-password" className={input} />
          <input name="confirm" type="password" required minLength={8} maxLength={200} placeholder="再輸入一次新密碼" autoComplete="new-password" className={input} />
          <p className="text-xs text-slate-500">修改後，其他裝置都會被登出。</p>
          {password.message}
          <button disabled={password.loading} className={button}>更新密碼</button>
        </form>
        )}
      </Section>

      <Section title="登入 Email">
        <p className="text-sm text-slate-600">目前：{user.email}</p>
        {!hasPassword ? <NoPasswordNote email={user.email} action="變更 Email" /> : (
        <form onSubmit={email.onSubmit} className="space-y-3">
          <input name="newEmail" type="email" required placeholder="新的 Email" autoComplete="email" className={input} />
          <input name="currentPassword" type="password" required placeholder="目前密碼" autoComplete="current-password" className={input} />
          <p className="text-xs text-slate-500">確認信會寄到新信箱，點連結確認後才會生效；舊信箱也會收到通知。</p>
          {email.message}
          <button disabled={email.loading} className={button}>寄出確認信</button>
        </form>
        )}
      </Section>

      {(googleEnabled || google) && (
        <Section title="Google 帳號">
          {status?.ok && <p className="text-sm text-emerald-700">{status.ok}</p>}
          {status?.error && <p className="text-sm text-red-600">{status.error}</p>}
          {google ? (
            <>
              <p className="text-sm text-slate-600">已連結：{google.email}</p>
              {hasPassword ? (
                <form onSubmit={unlink.onSubmit} className="space-y-3">
                  <input type="hidden" name="username" value={user.email} autoComplete="username" readOnly />
                  <input name="currentPassword" type="password" required placeholder="目前密碼" autoComplete="current-password" className={input} />
                  {unlink.message}
                  <button disabled={unlink.loading} className="rounded border px-4 py-2 disabled:opacity-50">取消連結</button>
                </form>
              ) : (
                <p className="text-xs text-slate-500">這是你目前唯一的登入方式，設定密碼後才能取消連結。</p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">連結後可以用 Google 帳號登入。</p>
              <a href="/api/auth/google?mode=link" className={`inline-block ${button}`}>連結 Google 帳號</a>
            </>
          )}
        </Section>
      )}
    </div>
  );
}

function EmailNotificationToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [result, setResult] = useState<Result>({});
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={on}
          onChange={async (e) => {
            const next = e.target.checked;
            setOn(next);
            const r = await submit("/api/account", "PATCH", { emailNotifications: next });
            if (r.error) setOn(!next);
            setResult(r.error ? r : { ok: next ? "已開啟 Email 通知" : "已關閉 Email 通知" });
          }}
        />
        也用 Email 通知我（被指派任務、任務有新留言、加入專案等）
      </label>
      <p className="text-xs text-slate-500">站內通知（右上角 🔔）一律會收到。</p>
      {result.error && <p className="text-sm text-red-600">{result.error}</p>}
      {result.ok && <p className="text-sm text-emerald-700">{result.ok}</p>}
    </div>
  );
}
