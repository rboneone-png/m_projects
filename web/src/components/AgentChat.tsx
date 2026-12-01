"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Msg = { role: "user" | "assistant"; content: string };
type Proposal = { id: string; summary: string; state?: "approved" | "rejected" };

const SUGGESTIONS = ["幫我摘要這個專案的進度", "有哪些逾期或有風險的任務？", "新增任務：寫 API 文件，指派給 Ben，下週五截止"];

export default function AgentChat({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const send = async (text: string) => {
    if (!text.trim() || loading) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/agent", { method: "POST", body: JSON.stringify({ messages: next, projectId }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "發生錯誤");
      setMessages([...next, { role: "assistant", content: data.text }]);
      setProposals((p) => [...p, ...data.proposed]);
    } catch (e) {
      setMessages([...next, { role: "assistant", content: `⚠️ ${(e as Error).message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const decide = async (id: string, decision: "approve" | "reject") => {
    const res = await fetch(`/api/actions/${id}`, { method: "POST", body: JSON.stringify({ decision }) });
    if (!res.ok) return alert((await res.json()).error);
    setProposals((ps) => ps.map((p) => (p.id === id ? { ...p, state: decision === "approve" ? "approved" : "rejected" } : p)));
    router.refresh();
  };

  return (
    <div className="flex h-[70vh] flex-col rounded-lg border bg-white">
      <div className="border-b px-4 py-2 font-semibold">AI 助理</div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {messages.length === 0 && (
          <div className="space-y-2">
            {(canEdit ? SUGGESTIONS : SUGGESTIONS.slice(0, 2)).map((s) => (
              <button key={s} onClick={() => send(s)} className="block w-full rounded border px-3 py-2 text-left hover:bg-slate-50">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : ""}>
            <div className={`inline-block whitespace-pre-wrap rounded-lg px-3 py-2 ${m.role === "user" ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
              {m.content}
            </div>
          </div>
        ))}
        {loading && <div className="text-slate-400">思考中…</div>}
        {proposals.map((p) => (
          <div key={p.id} className="rounded border border-amber-300 bg-amber-50 p-3">
            <div className="mb-2">🤖 {p.summary}</div>
            {p.state ? (
              <div className="text-xs text-slate-500">{p.state === "approved" ? "已確認" : "已拒絕"}</div>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => decide(p.id, "approve")} className="rounded bg-emerald-600 px-3 py-1 text-white">確認</button>
                <button onClick={() => decide(p.id, "reject")} className="rounded border px-3 py-1">拒絕</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input className="flex-1 rounded border px-3 py-2 text-sm" placeholder="問 AI 或叫它幫你建任務…" value={input} onChange={(e) => setInput(e.target.value)} />
        <button disabled={loading} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">送出</button>
      </form>
    </div>
  );
}
