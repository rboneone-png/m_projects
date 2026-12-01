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

export default function AccountSettings({ user }: { user: User }) {
  const router = useRouter();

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

      <Section title="修改密碼">
        <form onSubmit={password.onSubmit} className="space-y-3">
          <input type="hidden" name="username" value={user.email} autoComplete="username" readOnly />
          <input name="currentPassword" type="password" required placeholder="目前密碼" autoComplete="current-password" className={input} />
          <input name="newPassword" type="password" required minLength={8} maxLength={200} placeholder="新密碼（至少 8 字元）" autoComplete="new-password" className={input} />
          <input name="confirm" type="password" required minLength={8} maxLength={200} placeholder="再輸入一次新密碼" autoComplete="new-password" className={input} />
          <p className="text-xs text-slate-500">修改後，其他裝置都會被登出。</p>
          {password.message}
          <button disabled={password.loading} className={button}>更新密碼</button>
        </form>
      </Section>

      <Section title="登入 Email">
        <p className="text-sm text-slate-600">目前：{user.email}</p>
        <form onSubmit={email.onSubmit} className="space-y-3">
          <input name="newEmail" type="email" required placeholder="新的 Email" autoComplete="email" className={input} />
          <input name="currentPassword" type="password" required placeholder="目前密碼" autoComplete="current-password" className={input} />
          <p className="text-xs text-slate-500">確認信會寄到新信箱，點連結確認後才會生效；舊信箱也會收到通知。</p>
          {email.message}
          <button disabled={email.loading} className={button}>寄出確認信</button>
        </form>
      </Section>
    </div>
  );
}
