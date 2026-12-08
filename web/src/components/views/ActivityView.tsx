import Link from "next/link";
import { projectFeed } from "@/lib/projectActivity";
import LocalTime from "@/components/LocalTime";

export type Scope = { ids: string[]; project?: { id: string; name: string } };

/** 動態：單一專案或「所有專案」（scope.project 沒有值）共用 */
export default async function ActivityView({ scope, sp, filter }: { scope: Scope; sp: { before?: string; kind?: string; actor?: string; project?: string }; filter?: React.ReactNode }) {
  const project = scope.project;
  const raw = sp.before;
  const parsed = raw ? new Date(raw) : null;
  const before = parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined;
  const feed = await projectFeed(scope.ids, before);

  const actors = [...new Set(feed.items.map((i) => i.actor))].sort();
  const items = feed.items.filter((i) => (!sp.kind || (sp.kind === "comment") === (i.kind === "comment")) && (!sp.actor || i.actor === sp.actor));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {project && (
        <nav className="text-sm text-slate-500">
          <Link href={`/projects/${project.id}`} className="hover:underline">← {project.name}</Link>
        </nav>
      )}
      <h1 className="text-2xl font-bold">📰 {project ? "專案動態" : "動態"}</h1>
      <p className="text-sm text-slate-500">{project ? "這個專案" : "你參與的所有專案，"}所有任務的變更與留言，由新到舊。</p>
      <div className="flex flex-wrap items-center gap-2">
      {filter}
      <form method="get" className="flex flex-wrap items-center gap-2 text-sm" role="search">
        {sp.project && <input type="hidden" name="project" value={sp.project} />}
        <select aria-label="動態類型" name="kind" defaultValue={sp.kind ?? ""} className="rounded border bg-white px-2 py-1">
          <option value="">全部動態</option>
          <option value="comment">只看留言</option>
          <option value="change">只看變更</option>
        </select>
        <select aria-label="動態成員" name="actor" defaultValue={sp.actor ?? ""} className="rounded border bg-white px-2 py-1">
          <option value="">所有人</option>
          {actors.map((a) => <option key={a}>{a}</option>)}
        </select>
        <button className="rounded border bg-white px-2 py-1">套用</button>
      </form>
      </div>
      <ul className="divide-y rounded-lg border bg-white" data-testid="feed">
        {items.map((i) => (
          <li key={i.key} className="space-y-0.5 px-3 py-2 text-sm">
            <div>
              <span className="font-medium">{i.actor}</span> 在{" "}
              <Link href={`/projects/${i.projectId}/tasks/${i.taskId}`} className="font-medium text-blue-700 hover:underline">{i.taskTitle}</Link>
              {!project && <span className="ml-1 rounded bg-slate-100 px-1 text-xs text-slate-600">{i.projectName}</span>}
              {i.kind === "comment" ? " " : "："}
              <span className="text-slate-700">{i.text}</span>
              {i.viaAi && <span className="ml-1 rounded bg-violet-100 px-1 text-xs text-violet-700">透過 AI</span>}
            </div>
            <LocalTime iso={i.at} />
          </li>
        ))}
        {items.length === 0 && <li className="px-3 py-6 text-center text-slate-400">還沒有任何動態</li>}
      </ul>
      {feed.next && (
        <Link href={`?before=${encodeURIComponent(feed.next)}${sp.project ? `&project=${sp.project}` : ""}${sp.kind ? `&kind=${sp.kind}` : ""}${sp.actor ? `&actor=${encodeURIComponent(sp.actor)}` : ""}`} className="block rounded border bg-white py-2 text-center text-sm hover:bg-slate-50">載入更早的動態</Link>
      )}
    </div>
  );
}
