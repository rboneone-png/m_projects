import { db } from "@/lib/db";
import { loadSettings } from "@/lib/mech/settings";
import { ensureMechPeople, mechToday } from "@/lib/mech/service";
import { light } from "@/lib/mech/gate";
import MechWorkload from "@/components/mech/MechWorkload";

export const metadata = { title: "人力負荷 · 機構件" };

export default async function WorkloadPage() {
  const all = await db.mechProject.findMany({ select: { pm: true, owner: true } });
  await ensureMechPeople(all.flatMap((p) => [p.pm, p.owner])); // 補上舊專案用到、還不在名單的人
  const [people, projects] = await Promise.all([
    db.mechPerson.findMany({ orderBy: { name: "asc" } }),
    db.mechProject.findMany({ where: { status: { in: ["進行中", "等待外部"] } }, select: { pm: true, owner: true, due: true, status: true } }),
  ]);
  const cfg = await loadSettings();
  const today = mechToday();
  const rows = people.map((p) => {
    const pm = projects.filter((x) => x.pm === p.name).length;
    const ow = projects.filter((x) => x.owner === p.name).length;
    const red = projects.filter((x) => (x.pm === p.name || x.owner === p.name) && light(x.due, x.status, today, cfg.yellow) === "red").length;
    return { id: p.id, name: p.name, dept: p.dept, pm, owner: ow, total: pm + ow, red };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return <MechWorkload rows={rows} depts={cfg.depts} overload={cfg.overload} />;
}
