"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Candidate = { id: string; name: string; email: string; jobFunction: string };
type Member = { id: string; name: string; email: string; role: string; lastSeen?: string | null; open?: number };

/** 「最後上線」文字：從沒上線、剛剛、N 分鐘／小時／天前 */
export function lastSeenText(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "還沒上線過";
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (min < 5) return "剛剛在線上";
  if (min < 60) return `${min} 分鐘前上線`;
  if (min < 1440) return `${Math.floor(min / 60)} 小時前上線`;
  return `${Math.floor(min / 1440)} 天前上線`;
}

const LABEL: Record<string, string> = { owner: "擁有者", editor: "編輯者", viewer: "檢視者" };

export default function Members({
  projectId,
  members,
  canManage,
  currentUserId,
  candidates = [],
}: {
  projectId: string;
  members: Member[];
  canManage: boolean;
  currentUserId: string;
  candidates?: Candidate[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [error, setError] = useState("");

  const call = async (method: "POST" | "DELETE", body: object) => {
    setError("");
    const res = await fetch(`/api/projects/${projectId}/members`, { method, body: JSON.stringify(body) });
    if (!res.ok) return setError((await res.json()).error ?? "發生錯誤");
    router.refresh();
    return true;
  };

  return (
    <div className="rounded-lg border bg-white p-4">
      <h2 className="mb-3 font-semibold">成員</h2>
      <ul className="divide-y text-sm">
        {members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 py-2">
            {/* 名字與 Email 分兩行；Email 太長就截斷（滑過可看完整） */}
            <div className="min-w-0">
              <div className="truncate font-medium">{m.name}</div>
              <div className="truncate text-slate-500" title={m.email}>{m.email}</div>
              <div data-testid="last-seen" className="text-xs text-slate-400">{lastSeenText(m.lastSeen)}</div>
              {m.open !== undefined && <div data-testid="open-count" className="text-xs text-slate-400">{m.open} 件未完成</div>}
            </div>
            {canManage && m.id !== currentUserId ? (
              <div className="flex shrink-0 items-center gap-2">
                <select
                  value={m.role}
                  onChange={(e) => call("POST", { email: m.email, role: e.target.value })}
                  className="rounded border px-2 py-1"
                >
                  {Object.entries(LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <button onClick={() => call("DELETE", { userId: m.id })} className="whitespace-nowrap text-red-600">移除</button>
              </div>
            ) : (
              <span className="shrink-0 whitespace-nowrap text-slate-500">{LABEL[m.role] ?? m.role}</span>
            )}
          </li>
        ))}
      </ul>

      {canManage && (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("POST", { email, role })) setEmail("");
          }}
        >
          <select
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="選擇要加入的成員"
            className="min-w-0 flex-1 rounded border bg-white px-3 py-2 text-sm"
          >
            <option value="">{candidates.length ? "選擇成員…" : "沒有可加入的使用者"}</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.email}>
                {c.name}{c.jobFunction ? `（${c.jobFunction}）` : ""} · {c.email}
              </option>
            ))}
          </select>
          <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded border px-2 text-sm">
            <option value="editor">編輯者</option>
            <option value="viewer">檢視者</option>
            <option value="owner">擁有者</option>
          </select>
          <button className="whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-sm text-white">加入</button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
