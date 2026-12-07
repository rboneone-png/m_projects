import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadSettings } from "@/lib/mech/settings";
import { mechToday } from "@/lib/mech/service";
import { light } from "@/lib/mech/gate";
import MechWorkload from "@/components/mech/MechWorkload";

export const metadata = { title: "人力負荷 · 機構件" };

export default async function WorkloadPage() {
  // 人員＝「管理 → 使用者」的使用者（職能顯示在原本「部門」欄）；案子上還不是使用者的舊名字也列出，負荷才不會被漏掉
  const [users, projects, cfg, admin] = await Promise.all([
    db.user.findMany({ select: { id: true, name: true, jobFunction: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    db.mechProject.findMany({ where: { status: { in: ["進行中", "等待外部"] } }, select: { pm: true, owner: true, due: true, status: true } }),
    loadSettings(),
    getCurrentUser().then((u) => (u ? isAdmin(u) : false)),
  ]);
  const today = mechToday();
  const known = new Set(users.map((u) => u.name));
  const legacy = [...new Set(projects.flatMap((p) => [p.pm, p.owner]).filter((n) => n && !known.has(n)))];
  const people = [
    ...users.map((u) => ({ id: u.id, name: u.name, dept: u.jobFunction, legacy: false })),
    ...legacy.map((n) => ({ id: `legacy:${n}`, name: n, dept: "", legacy: true })),
  ];
  const rows = people.map((p) => {
    const pm = projects.filter((x) => x.pm === p.name).length;
    const ow = projects.filter((x) => x.owner === p.name).length;
    const red = projects.filter((x) => (x.pm === p.name || x.owner === p.name) && light(x.due, x.status, today, cfg.yellow) === "red").length;
    return { ...p, pm, owner: ow, total: pm + ow, red };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return <MechWorkload rows={rows} overload={cfg.overload} admin={admin} />;
}
