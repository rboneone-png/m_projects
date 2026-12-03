import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { loadStages } from "@/lib/mech/data";
import { light, parseSign, remainText } from "@/lib/mech/gate";
import { mechToday } from "@/lib/mech/service";
import MechProjectView from "@/components/mech/MechProjectView";

export const metadata = { title: "機構件專案 · M Projects" };

export default async function MechProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [stages, p, names] = await Promise.all([
    loadStages(),
    db.mechProject.findUnique({ where: { id }, include: { changes: { orderBy: { no: "asc" } }, checks: { orderBy: { order: "asc" } }, logs: { orderBy: { at: "desc" }, take: 200 } } }),
    db.mechProject.findMany({ select: { pm: true, owner: true } }),
  ]);
  if (!p) notFound();
  const today = mechToday();
  const people = [...new Set(names.flatMap((n) => [n.pm, n.owner]).filter(Boolean))].sort();
  return (
    <div className="space-y-3">
      <Link href="/mech" className="text-sm text-slate-500 hover:underline">← 看板</Link>
      <MechProjectView
        stages={stages}
        people={people}
        sign={parseSign(p.sign)}
        light={light(p.due, p.status, today)}
        remain={remainText(p.due, p.status, today)}
        project={{ id: p.id, code: p.code, name: p.name, grade: p.grade, stage: p.stage, status: p.status, pm: p.pm, owner: p.owner, start: p.start, due: p.due, note: p.note }}
        checks={p.checks.map((c) => ({ id: c.id, stage: c.stage, grp: c.grp, text: c.text, dept: c.dept, req: c.req, done: c.done, ev: c.ev }))}
        changes={p.changes.map((c) => ({ id: c.id, no: c.no, content: c.content, reason: c.reason, days: c.days, cost: c.cost, status: c.status }))}
        logs={p.logs.map((l) => ({ id: l.id, at: l.at.toISOString(), text: l.text, userName: l.userName }))}
      />
    </div>
  );
}
