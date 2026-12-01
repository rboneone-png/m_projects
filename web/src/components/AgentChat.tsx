"use client";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { readNdjson } from "@/lib/ndjson";
import { emptyReply, MAX_MESSAGE_LENGTH, reduceReply, type AgentEvent } from "@/lib/agent/events";
import Markdown from "./Markdown";

type Proposal = { id: string; summary: string; status: string };
type Msg = { id?: string; role: "user" | "assistant"; content: string; proposals: Proposal[] };
type ConversationItem = { id: string; title: string };

const SUGGESTIONS = ["幫我摘要這個專案的進度", "有哪些逾期或有風險的任務？", "新增任務：寫 API 文件，指派給 Ben，下週五截止"];
const TOOL_LABEL: Record<string, string> = {
  list_projects: "查詢專案",
  list_members: "查詢成員",
  list_tasks: "查詢任務",
  get_task: "查看任務詳情",
  propose_create_task: "準備新增任務",
  propose_update_task: "準備修改任務",
};

export default function AgentChat({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  // 長對話自動摘要：前 count 則已濃縮成 text，AI 只看摘要＋之後的訊息
  const [summary, setSummary] = useState<{ text: string; count: number } | null>(null);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<string | null>(null); // null＝閒置；""＝進行中但不顯示狀態文字
  const [error, setError] = useState("");
  // 管理者設定的 AI 使用權限與今天的剩餘次數
  const [quota, setQuota] = useState<{ allowed: boolean; reason?: string; limit: number; used: number; remaining: number | null; admin: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const loading = status !== null;

  const loadQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/quota");
      if (res.ok) setQuota(await res.json());
    } catch {
      // 取不到就不顯示
    }
  }, []);
  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  const loadList = useCallback(async () => {
    const res = await fetch(`/api/conversations?projectId=${encodeURIComponent(projectId)}`);
    if (res.ok) setConversations(await res.json());
  }, [projectId]);

  useEffect(() => {
    loadList();
  }, [loadList]);
  // 用大括號、不回傳值：新版瀏覽器的 scrollIntoView 會回傳 Promise，React 會把回傳值當成清除函式呼叫
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);
  useEffect(() => () => abortRef.current?.abort(), []); // 離開頁面時中止

  const openConversation = async (id: string | null) => {
    if (loading) return;
    setError("");
    setConversationId(id);
    setSummary(null);
    if (!id) return setMessages([]);
    const res = await fetch(`/api/conversations/${id}`);
    if (!res.ok) {
      setError((await res.json()).error ?? "無法載入對話");
      return loadList();
    }
    const detail = await res.json();
    setMessages(detail.messages);
    if (detail.summary && detail.summarizedCount > 0) setSummary({ text: detail.summary, count: detail.summarizedCount });
  };

  const deleteConversation = async () => {
    if (!conversationId || loading || !confirm("刪除這段對話？")) return;
    await fetch(`/api/conversations/${conversationId}`, { method: "DELETE" });
    setConversationId(null);
    setMessages([]);
    setSummary(null);
    loadList();
  };

  /** 更新最後一則（正在串流的）AI 回覆 */
  const updateLast = (fn: (m: Msg) => Msg) => setMessages((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);

  const send = async (text: string) => {
    text = text.trim();
    if (!text || loading) return;
    setMessages((ms) => [...ms, { role: "user", content: text, proposals: [] }, { role: "assistant", content: "", proposals: [] }]);
    setInput("");
    setError("");
    setStatus("思考中…");

    const abort = new AbortController();
    abortRef.current = abort;
    let reply = emptyReply();
    let changed = false;

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        body: JSON.stringify({ projectId, conversationId, message: text }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? "發生錯誤");

      await readNdjson<AgentEvent>(res.body, (e) => {
        reply = reduceReply(reply, e);
        switch (e.type) {
          case "conversation":
            setConversationId(e.id);
            break;
          case "turn":
            setStatus("思考中…");
            break;
          case "text":
          case "retry":
            updateLast((m) => ({ ...m, content: reply.text }));
            setStatus(e.type === "retry" ? "連線中斷，重試中…" : ""); // 文字已在顯示，不另外顯示狀態
            break;
          case "tool":
            setStatus(`${TOOL_LABEL[e.name] ?? e.name}…`);
            break;
          case "proposal":
            changed = true;
            updateLast((m) => ({ ...m, proposals: [...m.proposals, { id: e.id, summary: e.summary, status: "pending" }] }));
            break;
          case "error":
            setError(e.error);
            break;
        }
      });
    } catch (e) {
      if (abort.signal.aborted) {
        if (reply.text) updateLast((m) => ({ ...m, content: m.content + "（已停止）" }));
      } else {
        setError((e as Error).message);
      }
    } finally {
      abortRef.current = null;
      setStatus(null);
      void loadQuota();
      // 沒有內容的 AI 回覆不顯示（伺服器也不會保存）
      setMessages((ms) => ms.filter((m) => m.role === "user" || m.content || m.proposals.length));
      loadList();
      if (changed) router.refresh();
    }
  };

  const decide = async (id: string, decision: "approve" | "reject") => {
    const res = await fetch(`/api/actions/${id}`, { method: "POST", body: JSON.stringify({ decision }) });
    if (!res.ok) return setError((await res.json()).error ?? "發生錯誤");
    const status = decision === "approve" ? "approved" : "rejected";
    setMessages((ms) => ms.map((m) => ({ ...m, proposals: m.proposals.map((p) => (p.id === id ? { ...p, status } : p)) })));
    router.refresh();
  };

  return (
    <div className="flex h-[75vh] flex-col rounded-lg border bg-white">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="font-semibold">AI 助理</span>
        <select
          aria-label="對話紀錄"
          className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
          value={conversationId ?? ""}
          disabled={loading}
          onChange={(e) => openConversation(e.target.value || null)}
        >
          <option value="">＋ 新對話</option>
          {conversations.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
        {conversationId && (
          <button onClick={deleteConversation} disabled={loading} className="text-sm text-slate-400 hover:text-red-600" title="刪除對話">
            刪除
          </button>
        )}
      </div>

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
          <Fragment key={m.id ?? i}>
          {m.role === "user" ? (
            <div key={m.id ?? i} className="text-right">
              <div className="inline-block whitespace-pre-wrap rounded-lg bg-slate-900 px-3 py-2 text-left text-white">{m.content}</div>
            </div>
          ) : (
            <div key={m.id ?? i} className="space-y-2">
              {m.content && (
                <div className="rounded-lg bg-slate-100 px-3 py-2">
                  <Markdown>{m.content}</Markdown>
                </div>
              )}
              {m.proposals.map((p) => (
                <div key={p.id} className="rounded border border-amber-300 bg-amber-50 p-3">
                  <div className="mb-2 whitespace-pre-line">🤖 {p.summary}</div>
                  {p.status === "pending" ? (
                    <div className="flex gap-2">
                      <button onClick={() => decide(p.id, "approve")} className="rounded bg-emerald-600 px-3 py-1 text-white">確認</button>
                      <button onClick={() => decide(p.id, "reject")} className="rounded border px-3 py-1">拒絕</button>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">{p.status === "approved" ? "已確認" : "已拒絕"}</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {summary && i === summary.count - 1 && (
            <details className="rounded border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">
              <summary className="cursor-pointer">以上 {summary.count} 則已自動摘要，AI 之後只參考摘要（點此查看）</summary>
              <div className="mt-2 text-slate-700">
                <Markdown>{summary.text}</Markdown>
              </div>
            </details>
          )}
          </Fragment>
        ))}
        {status && <div className="animate-pulse text-slate-400">{status}</div>}
        {error && <div className="rounded bg-red-50 px-3 py-2 text-red-700">⚠️ {error}</div>}
        <div ref={bottomRef} />
      </div>

      {quota && !quota.allowed && (
        <div role="status" data-testid="quota-blocked" className="border-t bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {quota.reason === "blocked" ? "管理者尚未開放你使用 AI 功能，需要的話請聯絡管理者。" : `你今天的 AI 使用次數已用完（每天 ${quota.limit} 次），明天再試。`}
        </div>
      )}
      {quota && quota.allowed && quota.remaining !== null && (
        <div data-testid="quota-left" className="border-t px-3 pt-2 text-xs text-slate-500">
          今天還可以問 {quota.remaining} 次（每天 {quota.limit} 次）
        </div>
      )}
      <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input
          className="flex-1 rounded border px-3 py-2 text-sm disabled:bg-slate-50"
          disabled={quota ? !quota.allowed : false}
          placeholder="問 AI 或叫它幫你建任務…"
          maxLength={MAX_MESSAGE_LENGTH}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        {loading ? (
          <button type="button" onClick={() => abortRef.current?.abort()} className="rounded border px-3 py-2 text-sm">停止</button>
        ) : (
          <button disabled={quota ? !quota.allowed : false} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">送出</button>
        )}
      </form>
    </div>
  );
}
