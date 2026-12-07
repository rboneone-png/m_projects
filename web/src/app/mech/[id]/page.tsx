import { loadSettings } from "@/lib/mech/settings";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { mechScope } from "@/lib/mech/access";
import { loadStages } from "@/lib/mech/data";
import { light, parseSign, remainText } from "@/lib/mech/gate";
import { mechToday, loadUserNames } from "@/lib/mech/service";
import MechSchedule from "@/components/mech/MechSchedule";
import { planOf } from "@/lib/mech/projectPlan";
import MechProjectView from "@/components/mech/MechProjectView";

export const metadata = { title: "機構件專案 · M Projects" };

export default async function MechProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const scope = await mechScope((await getCurrentUser())!);
  const [stages, p, names] = await Promise.all([
    loadStages(),
    db.mechProject.findFirst({ where: { AND: [{ id }, scope] }, include: { tasks: { orderBy: { order: "asc" } }, changes: { orderBy: { no: "asc" } }, checks: { orderBy: { order: "asc" } }, logs: { orderBy: { at: "desc" }, take: 200 } } }),
    db.mechProject.findMany({ where: scope, select: { id: true, code: true, pm: true, owner: true }, orderBy: { code: "asc" } }),
  ]);
  if (!p) notFound();
  const cfg = await loadSettings();
  const today = mechToday();
  const at = names.findIndex((n) => n.id === id);
  const nav = { prev: at > 0 ? { id: names[at - 1].id, code: names[at - 1].code } : null, next: at >= 0 && at < names.length - 1 ? { id: names[at + 1].id, code: names[at + 1].code } : null };
  const people = await loadUserNames(); // 人員選項＝管理裡的使用者；案子上舊的名字由元件保留顯示
  return (
    <div className="space-y-3">
      <Link href="/mech" className="text-sm text-slate-500 hover:underline">← 看板</Link>
      <MechProjectView
        nav={nav}
        stay={Math.max(0, Math.floor((Date.now() - (p.logs.find((l) => l.text.startsWith("階段 ") || l.text.includes("進入 "))?.at ?? p.createdAt).getTime()) / 864e5))}
        admin={await isAdmin((await getCurrentUser())!)}
        stages={stages}
        people={people}
        sign={parseSign(p.sign)}
        light={light(p.due, p.status, today, cfg.yellow)}
        remain={remainText(p.due, p.status, today)}
        project={{ id: p.id, code: p.code, name: p.name, grade: p.grade, stage: p.stage, status: p.status, pm: p.pm, owner: p.owner, start: p.start, due: p.due, note: p.note }}
        checks={p.checks.map((c) => ({ id: c.id, stage: c.stage, grp: c.grp, text: c.text, dept: c.dept, req: c.req, done: c.done, ev: c.ev }))}
        changes={p.changes.map((c) => ({ id: c.id, no: c.no, content: c.content, reason: c.reason, days: c.days, cost: c.cost, status: c.status }))}
        logs={p.logs.map((l) => ({ id: l.id, at: l.at.toISOString(), text: l.text, userName: l.userName }))}
      />
      <MechSchedule
        people={people}
        projectId={p.id}
        stages={stages.map((s) => ({ idx: s.idx, code: s.code, name: s.name, days: s.days, pre: s.pre }))}
        applicable={[...new Set(p.checks.map((c) => c.stage))].sort((a, b) => a - b)}
        stage={p.stage}
        status={p.status}
        start={p.start}
        plan={planOf(p.plan)}
        tasks={p.tasks.map((t) => ({ id: t.id, name: t.name, s: t.s, e: t.e, owner: t.owner, done: t.done, pre: t.pre.split(",").filter(Boolean) }))}
      />
    </div>
  );
}
