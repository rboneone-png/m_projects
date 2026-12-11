import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadStages } from "@/lib/mech/data";
import { loadSettings } from "@/lib/mech/settings";
import MechSettingsForm from "@/components/mech/MechSettingsForm";

export const metadata = { title: "設定 · 機構專案" };

export default async function MechSettingsPage() {
  const user = (await getCurrentUser())!;
  const [stages, cfg, tpl, projects] = await Promise.all([
    loadStages(),
    loadSettings(),
    db.mechTemplate.findMany({ orderBy: { order: "asc" } }),
    db.mechProject.groupBy({ by: ["stage"], _count: { _all: true } }),
  ]);
  return (
    <MechSettingsForm
      admin={await isAdmin(user)}
      cfg={cfg}
      stages={stages.map((s) => ({ ...s, projects: projects.find((p) => p.stage === s.idx)?._count._all ?? 0 }))}
      templates={tpl.map((t) => ({ id: t.id, stage: t.stage, text: t.text, grp: t.grp, dept: t.dept, req: t.req, grades: t.grades }))}
    />
  );
}
