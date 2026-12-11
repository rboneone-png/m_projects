import { getCurrentUser } from "@/lib/auth";
import { mechScope } from "@/lib/mech/access";
import { loadSettings } from "@/lib/mech/settings";
import { db } from "@/lib/db";
import { loadStages } from "@/lib/mech/data";
import { light } from "@/lib/mech/gate";
import { mechToday } from "@/lib/mech/service";
import { planOf } from "@/lib/mech/projectPlan";
import MechGantt, { type GanttProject } from "@/components/mech/MechGantt";

export const metadata = { title: "甘特圖 · 機構專案" };

export default async function GanttPage() {
  const scope = await mechScope((await getCurrentUser())!);
  const [stages, rows] = await Promise.all([
    loadStages(),
    db.mechProject.findMany({
      where: scope,
      include: { tasks: { orderBy: { order: "asc" } }, changes: { select: { no: true, date: true, content: true, days: true } }, checks: { select: { stage: true, req: true, done: true } } },
      orderBy: { code: "asc" },
    }),
  ]);
  const cfg = await loadSettings();
  const today = mechToday();
  const projects: GanttProject[] = rows.map((p) => {
    const req = p.checks.filter((c) => c.req);
    return {
      id: p.id, code: p.code, name: p.name, grade: p.grade, stage: p.stage, status: p.status, pm: p.pm, owner: p.owner, start: p.start, due: p.due,
      light: light(p.due, p.status, today, cfg.yellow),
      pct: req.length ? Math.round((req.filter((c) => c.done).length / req.length) * 100) : p.status === "已完成" ? 100 : 0,
      applicable: [...new Set(p.checks.map((c) => c.stage))].sort((a, b) => a - b),
      plan: planOf(p.plan),
      tasks: p.tasks.map((t) => ({ id: t.id, name: t.name, s: t.s, e: t.e, owner: t.owner, done: t.done, pre: t.pre.split(",").filter(Boolean) })),
      changes: p.changes,
    };
  });
  return <MechGantt today={today} stages={stages.map((s) => ({ idx: s.idx, code: s.code, name: s.name, days: s.days, pre: s.pre }))} projects={projects} />;
}
