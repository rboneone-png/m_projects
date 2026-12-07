import { getCurrentUser } from "@/lib/auth";
import { mechScope } from "@/lib/mech/access";
import { loadSettings } from "@/lib/mech/settings";
import { db } from "@/lib/db";
import { loadStages } from "@/lib/mech/data";
import { light, parseSign, remainText, missingSigners } from "@/lib/mech/gate";
import { loadUserNames, mechToday } from "@/lib/mech/service";
import MechBoard, { type BoardProject } from "@/components/mech/MechBoard";
import { nextMechCode } from "@/lib/mech/data";

export const metadata = { title: "機構件專案看板 · M Projects" };

export default async function MechPage() {
  const scope = await mechScope((await getCurrentUser())!); // 非管理者只看得到和自己有關的專案
  const [stages, rows, code, userNames] = await Promise.all([
    loadStages(),
    db.mechProject.findMany({ where: scope, include: { checks: { select: { stage: true, req: true, done: true } }, _count: { select: { changes: true } }, logs: { where: { OR: [{ text: { startsWith: "階段 " } }, { text: { contains: "進入 " } }] }, orderBy: { at: "desc" }, take: 1, select: { at: true } } }, orderBy: { createdAt: "asc" } }),
    nextMechCode(),
    loadUserNames(),
  ]);
  const cfg = await loadSettings();
  const today = mechToday();
  const gs = stages.map(({ idx, code, name, signers }) => ({ idx, code, name, signers }));
  const projects: BoardProject[] = rows.map((p) => {
    const cur = p.checks.filter((c) => c.stage === p.stage && c.req);
    const sign = parseSign(p.sign);
    const signers = stages.find((s) => s.idx === p.stage)?.signers ?? [];
    return {
      id: p.id, code: p.code, name: p.name, grade: p.grade, stage: p.stage, status: p.status, pm: p.pm, owner: p.owner, due: p.due, note: p.note,
      changes: p._count.changes, reqTotal: cur.length, reqDone: cur.filter((c) => c.done).length,
      signTotal: signers.length, signDone: signers.length - missingSigners(sign, gs, p.stage).length,
      stay: Math.max(0, Math.floor((Date.now() - (p.logs[0]?.at ?? p.createdAt).getTime()) / 864e5)),
      light: light(p.due, p.status, today, cfg.yellow), remain: remainText(p.due, p.status, today),
    };
  });
  return <MechBoard stages={stages.map((s) => ({ idx: s.idx, code: s.code, name: s.name }))} projects={projects} nextCode={code} userNames={userNames} />;
}
