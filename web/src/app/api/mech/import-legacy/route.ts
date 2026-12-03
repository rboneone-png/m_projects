import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { createMechProject, loadStages, nextMechCode } from "@/lib/mech/data";
import { parseLegacy } from "@/lib/mech/legacy";

const Body = z.object({ data: z.unknown(), dryRun: z.boolean().default(false) }).strict();

// 匯入原成品的備份 JSON：專案編號／變更單號已存在的一律略過（不覆蓋）
export const POST = withMech(async (user, req) => {
  const { data, dryRun } = Body.parse(await readJson(req));
  const stages = await loadStages();
  const parsed = parseLegacy(data, stages.length);
  const errors = [...parsed.errors];
  const haveP = new Map((await db.mechProject.findMany({ select: { id: true, code: true } })).map((p) => [p.code, p.id]));
  const haveC = new Set((await db.mechChange.findMany({ select: { no: true } })).map((c) => c.no));
  const newProjects = parsed.projects.filter((p) => !p.code || !haveP.has(p.code));
  const skippedP = parsed.projects.length - newProjects.length;
  const importedCodes = new Set(newProjects.map((p) => p.code).filter(Boolean));
  const newChanges = parsed.changes.filter((c) => {
    if (haveC.has(c.no)) return false;
    if (!haveP.has(c.code) && !importedCodes.has(c.code)) { errors.push(`變更單 ${c.no} 找不到專案「${c.code}」，已略過`); return false; }
    return true;
  });
  const newPeople = Object.keys(parsed.people);
  if (dryRun) return NextResponse.json({ projects: newProjects.length, changes: newChanges.length, people: newPeople.length, skipped: skippedP, errors, dryRun });

  for (const p of newProjects) {
    const code = p.code || (await nextMechCode());
    const base = { code, name: p.name, grade: p.grade, pm: p.pm, owner: p.owner, start: p.start, due: p.due };
    let id: string;
    if (p.packed) {
      // 新格式備份：檢核項目照備份逐項還原（含已完成、證據、自訂項目）
      id = (await db.mechProject.create({ data: { ...base, stage: p.stage, status: p.status, note: p.note, sign: JSON.stringify(p.sign), checks: { create: p.checks.map((c, order) => ({ ...c, order })) } } })).id;
    } else {
      // 舊格式：沒有逐項勾選資料。依目前階段套模板，已經過的關卡視為完成，已結案則全部完成
      id = (await createMechProject(base, user.name)).id;
      await db.mechProject.update({ where: { id }, data: { stage: p.stage, status: p.status, note: p.note } });
      await db.mechCheck.updateMany({ where: { projectId: id, ...(p.status === "已完成" ? {} : { stage: { lt: p.stage } }) }, data: { done: true } });
      if (p.checks.length) await db.mechCheck.createMany({ data: p.checks.map((c, i) => ({ projectId: id, ...c, grp: c.grp || "自訂", order: 100_000 + i })) });
      await db.mechLog.deleteMany({ where: { projectId: id } });
    }
    await db.mechLog.createMany({ data: [...p.log.map((l) => ({ projectId: id, text: l.t, userName: "", at: /^\d{4}-\d{2}-\d{2}$/.test(l.d) ? new Date(`${l.d}T12:00:00`) : new Date() })), { projectId: id, text: "由原看板備份匯入", userName: user.name }] });
    haveP.set(code, id);
  }
  for (const c of newChanges) {
    const { code, ...rest } = c;
    await db.mechChange.create({ data: { ...rest, ck: JSON.stringify(c.ck), projectId: haveP.get(code)! } });
  }
  const have = new Set((await db.mechPerson.findMany({ select: { name: true } })).map((p) => p.name));
  const persons = new Set([...newPeople, ...newProjects.flatMap((p) => [p.pm, p.owner])].filter(Boolean));
  const fresh = [...persons].filter((n) => !have.has(n));
  if (fresh.length) await db.mechPerson.createMany({ data: fresh.map((name) => ({ name, dept: parsed.people[name] ?? "" })) });
  return NextResponse.json({ projects: newProjects.length, changes: newChanges.length, people: fresh.length, skipped: skippedP, errors, dryRun });
});
