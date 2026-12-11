import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { mechScope } from "@/lib/mech/access";
import { isAdmin } from "@/lib/admin";
import { loadSettings } from "@/lib/mech/settings";
import { mechToday } from "@/lib/mech/service";
import { light } from "@/lib/mech/gate";
import MechWorkload from "@/components/mech/MechWorkload";

export const metadata = { title: "人力負荷 · 機構專案" };

export default async function WorkloadPage() {
  // 人員＝「管理 → 使用者」的使用者（職能顯示在原本「部門」欄）；案子上還不是使用者的舊名字也列出，負荷才不會被漏掉
  const me = (await getCurrentUser())!;
  const admin = await isAdmin(me);
  // 非管理者只看得到自己的負荷（只算和自己有關的專案）；管理者看全部人
  const [users, projects, cfg] = await Promise.all([
    db.user.findMany({ where: admin ? {} : { id: me.id }, select: { id: true, name: true, jobFunction: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    db.mechProject.findMany({ where: { AND: [{ status: { in: ["進行中", "等待外部"] } }, await mechScope(me)] }, select: { pm: true, owner: true, due: true, status: true } }),
    loadSettings(),
  ]);
  const today = mechToday();
  const known = new Set(users.map((u) => u.name));
  const legacy = !admin ? [] : [...new Set(projects.flatMap((p) => [p.pm, p.owner]).filter((n) => n && !known.has(n)))];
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
