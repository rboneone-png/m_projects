import { getCurrentUser } from "@/lib/auth";
import { mechScope } from "@/lib/mech/access";
import { db } from "@/lib/db";
import { parseCk } from "@/lib/mech/change";
import { loadSettings } from "@/lib/mech/settings";
import MechChanges from "@/components/mech/MechChanges";

export const metadata = { title: "變更申請 · 機構專案" };

export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const scope = await mechScope((await getCurrentUser())!);
  const [rows, projects] = await Promise.all([
    db.mechChange.findMany({ where: { project: scope }, include: { project: { select: { code: true } } }, orderBy: { no: "desc" } }),
    db.mechProject.findMany({ where: scope, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);
  const { project } = await searchParams;
  const cfg = await loadSettings();
  return (
    <MechChanges
      projects={projects}
      limits={{ days: cfg.chgDays, cost: cfg.chgCost }}
      initialProjectId={projects.some((p) => p.id === project) ? project : undefined}
      changes={rows.map((c) => ({
        id: c.id, no: c.no, projectCode: c.project.code, date: c.date, by: c.by, ctype: c.ctype, content: c.content, reason: c.reason,
        days: c.days, cost: c.cost, remold: c.remold, status: c.status, approver: c.approver, ck: parseCk(c.ck),
      }))}
    />
  );
}
