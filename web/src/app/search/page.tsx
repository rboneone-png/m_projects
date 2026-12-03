import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { MAX_QUERY, SEARCH_LIMIT, searchTasks } from "@/lib/search";
import { highlightParts } from "@/lib/snippet";

export const dynamic = "force-dynamic";
export const metadata = { title: "搜尋 · M Projects" };

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/search");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, MAX_QUERY);
  const all = q ? await searchTasks(user.id, q) : [];
  const projects = [...new Map(all.map((h) => [h.projectId, h.projectName])).entries()];
  const hits = all.filter((h) => (!sp.status || h.status === sp.status) && (!sp.project || h.projectId === sp.project));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">🔍 搜尋</h1>
      <form action="/search" role="search" className="flex gap-2">
        <input
          name="q"
          type="search"
          aria-label="搜尋關鍵字"
          defaultValue={q}
          maxLength={MAX_QUERY}
          autoFocus
          placeholder="搜尋任務標題、描述、留言、檢查清單"
          className="min-w-0 flex-1 rounded border bg-white px-3 py-2"
        />
        <button className="shrink-0 rounded bg-slate-900 px-4 py-2 text-white">搜尋</button>
      </form>
      {q && all.length > 0 && (
        <form action="/search" className="flex flex-wrap items-center gap-2 text-sm">
          <input type="hidden" name="q" value={q} />
          <select aria-label="狀態篩選" name="status" defaultValue={sp.status ?? ""} className="rounded border bg-white px-2 py-1">
            <option value="">所有狀態</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="專案篩選" name="project" defaultValue={sp.project ?? ""} className="rounded border bg-white px-2 py-1">
            <option value="">所有專案</option>
            {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button className="rounded border bg-white px-2 py-1">套用</button>
        </form>
      )}
      {q && (
        <p className="text-sm text-slate-500" data-testid="result-count">
          {all.length === 0 ? `找不到「${q}」` : hits.length === 0 ? `「${q}」：沒有符合篩選的任務` : `「${q}」：${all.length >= SEARCH_LIMIT ? `前 ${SEARCH_LIMIT}` : hits.length} 個任務`}
        </p>
      )}
      <ul className="space-y-2" data-testid="results">
        {hits.map((h) => (
          <li key={h.taskId} className="rounded-lg border bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/projects/${h.projectId}/tasks/${h.taskId}`} className="font-medium text-blue-700 hover:underline">{h.title}</Link>
              <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">{STATUS[h.status] ?? h.status}</span>
              <span className="text-xs text-slate-500">{h.projectName}</span>
            </div>
            {h.where !== "標題" && (
              <p className="mt-1 text-sm text-slate-600">
                <span className="mr-1 text-xs text-slate-400">{h.where}</span>
                {highlightParts(h.text, q).map(([t, hit], i) => (hit ? <mark key={i} className="bg-yellow-200">{t}</mark> : <span key={i}>{t}</span>))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
