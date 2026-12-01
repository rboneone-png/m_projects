"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readNdjson } from "@/lib/ndjson";
import type { AgentEvent } from "@/lib/agent/agent";

type Msg = { role: "user" | "assistant"; content: string };
type Proposal = { id: string; summary: string; state?: "approved" | "rejected" };

const SUGGESTIONS = ["幫我摘要這個專案的進度", "有哪些逾期或有風險的任務？", "新增任務：寫 API 文件，指派給 Ben，下週五截止"];
const TOOL_LABEL: Record<string, string> = {
  list_projects: "查詢專案",
  list_members: "查詢成員",
  list_tasks: "查詢任務",
  propose_create_task: "準備新增任務",
  propose_update_task: "準備修改任務",
};

export default function AgentChat({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<string | null>(null); // null＝閒置；""＝進行中但不顯示狀態文字
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const loading = status !== null;

  // 用大括號、不回傳值：新版瀏覽器的 scrollIntoView 會回傳 Promise，React 會把回傳值當成清除函式呼叫
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, proposals, status]);
  useEffect(() => () => abortRef.current?.abort(), []); // 離開頁面時中止

  const setReply = (fn: (s: string) => string) =>
    setMessages((ms) => {
      const last = ms[ms.length - 1];
      return [...ms.slice(0, -1), { ...last, content: fn(last.content) }];
    });

  const send = async (text: string) => {
    if (!text.trim() || loading) return;
    // 送給後端的歷史：略過被中止而沒有內容的 AI 回覆
    const history = [...messages, { role: "user" as const, content: text }].filter((m) => m.content.trim());
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setStatus("思考中…");

    const abort = new AbortController();
    abortRef.current = abort;
    let turnStart = 0; // 本輪文字開始的位置，重試時退回這裡
    let reply = "";
    let newTurn = false;
    let changed = false; // 是否需要重新整理看板

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        body: JSON.stringify({ messages: history, projectId }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? "發生錯誤");

      await readNdjson<AgentEvent>(res.body, (e) => {
        switch (e.type) {
          case "turn":
            newTurn = true;
            turnStart = reply.length;
            setStatus("思考中…");
            break;
          case "text": {
            // 多輪回覆（工具呼叫前後）之間空一行
            const chunk = (newTurn && reply.trim() ? "\n\n" : "") + e.text;
            newTurn = false;
            reply += chunk;
            setReply(() => reply);
            setStatus(""); // 文字已在顯示，不另外顯示狀態
            break;
          }
          case "tool":
            setStatus(`${TOOL_LABEL[e.name] ?? e.name}…`);
            break;
          case "proposal":
            changed = true;
            setProposals((p) => [...p, { id: e.id, summary: e.summary }]);
            break;
          case "retry":
            reply = reply.slice(0, turnStart);
            setReply(() => reply);
            setStatus("連線中斷，重試中…");
            break;
          case "error":
            reply += `${reply ? "\n\n" : ""}⚠️ ${e.error}`;
            setReply(() => reply);
            break;
        }
      });
    } catch (e) {
      if (abort.signal.aborted) {
        if (reply) setReply((s) => s + "（已停止）");
      } else {
        setReply((s) => `${s}${s ? "\n\n" : ""}⚠️ ${(e as Error).message}`);
      }
    } finally {
      abortRef.current = null;
      setStatus(null);
      if (changed) router.refresh();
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
        {messages.map((m, i) =>
          m.content || m.role === "user" ? (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <div className={`inline-block whitespace-pre-wrap rounded-lg px-3 py-2 text-left ${m.role === "user" ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
                {m.content}
              </div>
            </div>
          ) : null,
        )}
        {status && <div className="animate-pulse text-slate-400">{status}</div>}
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
        <div ref={bottomRef} />
      </div>
      <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input className="flex-1 rounded border px-3 py-2 text-sm" placeholder="問 AI 或叫它幫你建任務…" value={input} onChange={(e) => setInput(e.target.value)} />
        {loading ? (
          <button type="button" onClick={() => abortRef.current?.abort()} className="rounded border px-3 py-2 text-sm">停止</button>
        ) : (
          <button className="rounded bg-slate-900 px-3 py-2 text-sm text-white">送出</button>
        )}
      </form>
    </div>
  );
}
