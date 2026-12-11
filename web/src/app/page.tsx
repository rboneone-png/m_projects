import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isRole, ROLE_LABEL } from "@/lib/permissions";
import { parseDateOnly, todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import NewProjectForm from "@/components/NewProjectForm";
import LocalTime from "@/components/LocalTime";
import StarButton from "@/components/StarButton";
import ProjectFilter from "@/components/ProjectFilter";
import { colorHex } from "@/lib/projectColors";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const memberships = await db.projectMember.findMany({
    where: { userId: user.id },
    include: { project: true },
    orderBy: { project: { createdAt: "desc" } },
  });

  const industries = await db.industry.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { name: true } });
  const starredIds = new Set((await db.projectStar.findMany({ where: { userId: user.id }, select: { projectId: true } })).map((s) => s.projectId));
  // 有星號的排最前面，其餘維持原本順序（新 → 舊）
  const byStar = (a: (typeof memberships)[number], b: (typeof memberships)[number]) => Number(starredIds.has(b.projectId)) - Number(starredIds.has(a.projectId));
  const activeMemberships = memberships.filter((m) => !m.project.archivedAt).sort(byStar);
  const archivedMemberships = memberships.filter((m) => m.project.archivedAt);

  // 每個專案的進度：任務數、完成數、逾期數、我負責還沒完成的數量
  const ids = memberships.map((m) => m.projectId);
  const todayStr = todayIn(reminderTimeZone());
  const today = parseDateOnly(todayStr)!;
  const open = { status: { not: "done" } };
  const [byStatus, overdueBy, mineBy, myOverdue, myToday, lastBy, memberBy, roster] = await Promise.all([
    db.task.groupBy({ by: ["projectId", "status"], where: { projectId: { in: ids } }, _count: { _all: true } }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, ...open, dueDate: { lt: today } }, _count: { _all: true } }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, ...open, assigneeId: user.id }, _count: { _all: true } }),
    db.task.count({ where: { projectId: { in: activeMemberships.map((m) => m.projectId) }, ...open, assigneeId: user.id, dueDate: { lt: today } } }),
    db.task.count({ where: { projectId: { in: activeMemberships.map((m) => m.projectId) }, ...open, assigneeId: user.id, dueDate: today } }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids } }, _max: { updatedAt: true } }),
    db.projectMember.groupBy({ by: ["projectId"], where: { projectId: { in: ids } }, _count: { _all: true } }),
    db.projectMember.findMany({ where: { projectId: { in: ids }, role: { in: ["editor", "viewer"] } }, select: { projectId: true, role: true, user: { select: { name: true } } } }),
  ]);
  // 接案人員＝編輯者；PM＝檢視者（和儀表板的人員清單一致）
  const namesOf = (id: string, role: string) => roster.filter((r) => r.projectId === id && r.role === role).map((r) => r.user.name).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const lastActive = (id: string) => lastBy.find((r) => r.projectId === id)?._max.updatedAt ?? null;
  // 排序：預設（新建的在前）｜recent 最近有更新的在前｜name 名稱；有星號的永遠在最前面
  const sort = (await searchParams).sort;
  if (sort === "recent" || sort === "name") {
    activeMemberships.sort(
      (a, b) =>
        byStar(a, b) ||
        (sort === "name" ? a.project.name.localeCompare(b.project.name, "zh-Hant") : (lastActive(b.projectId)?.getTime() ?? 0) - (lastActive(a.projectId)?.getTime() ?? 0)),
    );
  }
  const stat = (id: string) => {
    const rows = byStatus.filter((r) => r.projectId === id);
    const total = rows.reduce((n, r) => n + r._count._all, 0);
    const done = rows.find((r) => r.status === "done")?._count._all ?? 0;
    return {
      total,
      done,
      overdue: overdueBy.find((r) => r.projectId === id)?._count._all ?? 0,
      mine: mineBy.find((r) => r.projectId === id)?._count._all ?? 0,
    };
  };

  // 依產業分組：先照產業清單順序，再來是清單以外（已被刪除）的產業，最後是未指定
  const NONE = "未指定產業";
  const order = industries.map((i) => i.name);
  const groupMap = new Map<string, typeof activeMemberships>();
  for (const m of activeMemberships) groupMap.set(m.project.industry || NONE, [...(groupMap.get(m.project.industry || NONE) ?? []), m]);
  const rank = (k: string) => (k === NONE ? 1e9 : order.includes(k) ? order.indexOf(k) : 1e6);
  const groups = [...groupMap.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "zh-Hant")).map(([label, items]) => ({ key: label, label, items }));

  const renderCard = ({ project: p, role }: (typeof memberships)[number]) => {
          const st = stat(p.id);
          const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
          return (
          <li key={p.id} className="relative" data-testid="project-card" data-name={p.name.toLowerCase()}>
            <StarButton projectId={p.id} initial={starredIds.has(p.id)} className="absolute bottom-3 right-3 z-10" />
            <Link href={`/projects/${p.id}`} className="block rounded-lg border bg-white p-4 hover:shadow" style={colorHex(p.color) ? { borderLeft: `6px solid ${colorHex(p.color)}` } : undefined}>
              <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
                <div className="min-w-0 flex-1 sm:w-2/5 sm:flex-none">
                  <span className="block font-medium">{p.name}{p.archivedAt && <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs text-slate-500">已封存</span>}{p.industry && <span className="ml-2 rounded bg-blue-50 px-1.5 text-xs text-blue-700" data-testid="card-industry">{p.industry}</span>}</span>
              <div className="text-sm text-slate-500">{st.total} 個任務<span data-testid="member-count"> · {memberBy.find((r) => r.projectId === p.id)?._count._all ?? 0} 位成員</span>{lastActive(p.id) && <span data-testid="last-active"> · 最近更新 <LocalTime iso={lastActive(p.id)!.toISOString()} /></span>}</div>
                </div>
                {/* 專案概述（專案描述）：卡片中間，最多顯示 3 行；完整內容在專案頁 */}
                <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1" data-testid="card-overview">
                  {p.description && <p className="line-clamp-3 whitespace-pre-line break-words text-sm text-slate-600" title={p.description}>{p.description}</p>}
                </div>
                <span className="shrink-0 rounded bg-slate-100 px-2 text-xs text-slate-600">
                  {isRole(role) ? ROLE_LABEL[role] : role}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600" data-testid="card-people">
                <span>接案人員：<span data-col="contractors">{namesOf(p.id, "editor").join("、") || <span className="text-slate-300">—</span>}</span></span>
                <span>PM：<span data-col="pm">{namesOf(p.id, "viewer").join("、") || <span className="text-slate-300">—</span>}</span></span>
              </div>
              {st.total > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <div
                    role="progressbar"
                    aria-label={`${p.name} 完成進度`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    className="h-2 w-32 overflow-hidden rounded-full bg-slate-200"
                  >
                    <div className="h-full bg-green-500" style={{ width: `${pct}%` }} />
                  </div>
                  <span>已完成 {st.done}/{st.total}（{pct}%）</span>
                  {st.overdue > 0 && <span className="font-medium text-red-600">⚠️ {st.overdue} 個逾期</span>}
                  {st.mine > 0 && <span>我負責 {st.mine} 個未完成</span>}
                </div>
              )}
            </Link>
          </li>
          );
        };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">我的專案</h1>
      {(myOverdue > 0 || myToday > 0) && (
        <Link href="/my-tasks" data-testid="today-summary" className="block rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 hover:bg-amber-100">
          你負責的任務：{myOverdue > 0 && <strong className="text-red-700">{myOverdue} 個已逾期</strong>}
          {myOverdue > 0 && myToday > 0 && "、"}
          {myToday > 0 && <strong>{myToday} 個今天到期</strong>} → 查看我的任務
        </Link>
      )}
      <NewProjectForm industries={industries.map((i) => i.name)} />
      {memberships.length > 5 && <ProjectFilter />}
      {activeMemberships.length > 1 && (
        <form method="get" className="flex items-center gap-2 text-sm">
          <select aria-label="專案排序" name="sort" defaultValue={sort ?? ""} className="rounded border bg-white px-2 py-1">
            <option value="">排序：最新建立</option>
            <option value="recent">排序：最近更新</option>
            <option value="name">排序：名稱</option>
          </select>
          <button className="rounded border bg-white px-2 py-1">套用</button>
        </form>
      )}
      {memberships.length === 0 && <p className="text-slate-500">還沒有專案，先建立一個。</p>}
      {memberships.length > 0 && activeMemberships.length === 0 && <p className="text-slate-500">所有專案都已封存。</p>}
      {/* 依產業分組，每組預設收合；組內維持原本排序（星號優先） */}
      <div className="space-y-2">
        {groups.map((g) => (
          <details key={g.key} className="group rounded-lg border bg-slate-50/50" data-testid="industry-group" data-industry={g.label}>
            <summary className="flex cursor-pointer select-none items-center justify-between px-3 py-2 font-semibold">
              <span>🏭 {g.label}</span>
              <span className="rounded bg-slate-200 px-2 text-xs font-normal text-slate-600">{g.items.length} 個專案</span>
            </summary>
            <ul className="space-y-2 p-2 pt-0">{g.items.map(renderCard)}</ul>
          </details>
        ))}
      </div>
      {archivedMemberships.length > 0 && (
        <details className="rounded-lg border bg-white p-3" data-testid="archived">
          <summary className="cursor-pointer text-sm text-slate-600">已封存的專案（{archivedMemberships.length}）</summary>
          <ul className="mt-3 space-y-2">{archivedMemberships.map(renderCard)}</ul>
        </details>
      )}
    </div>
  );
}
