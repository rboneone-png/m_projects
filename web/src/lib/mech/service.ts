import { TaskInputError } from "@/lib/tasks";
import "server-only";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";
import { todayIn } from "@/lib/dates";
import { reminderTimeZone } from "@/lib/reminders";
import { asGateStages, loadStages } from "./data";
import { nextStage, parseSign, unmet, type Unmet } from "./gate";

export const mechToday = () => todayIn(reminderTimeZone());

export async function getMechProject(id: string) {
  const p = await db.mechProject.findUnique({ where: { id }, include: { checks: { orderBy: { order: "asc" } } } });
  if (!p) throw new PermissionError("找不到這個專案", 404);
  return p;
}

export const addMechLog = (projectId: string, text: string, userName: string) => db.mechLog.create({ data: { projectId, text, userName } });

export class GateError extends Error {
  constructor(public unmetItems: Unmet) {
    super(`關卡尚未通過，還有 ${unmetItems.list.length} 項必要確認或簽核未完成`);
  }
}

/** 移到某一關（往前需通過關卡檢查，除非 force 並寫明原因）；往回退不檢查 */
export async function moveMechProject(id: string, target: number, userName: string, opts: { force?: boolean; reason?: string } = {}) {
  const p = await getMechProject(id);
  const stages = await loadStages();
  if (!Number.isInteger(target) || target < 0 || target >= stages.length) throw new TaskInputError("不存在的關卡");
  if (target === p.stage) return p;
  let note = "";
  if (target > p.stage) {
    const u = unmet(p.checks, parseSign(p.sign), asGateStages(stages), p.stage, target);
    if (u.list.length) {
      if (!opts.force) throw new GateError(u);
      if (!opts.reason?.trim()) throw new TaskInputError("仍要放行時，請寫明原因");
      note = `（必要項目未完成仍放行：${opts.reason.trim()}）`;
    }
  }
  const label = (i: number) => `${stages[i].code} ${stages[i].name}`;
  await db.mechProject.update({ where: { id }, data: { stage: target } });
  await addMechLog(id, `階段 ${label(p.stage)} → ${label(target)}${note}`, userName);
  return getMechProject(id);
}

/** 完成目前關卡：進入下一個有項目的關卡；已是最後關卡就結案 */
export async function completeMechStage(id: string, userName: string, opts: { force?: boolean; reason?: string } = {}) {
  const p = await getMechProject(id);
  const stages = await loadStages();
  const gs = asGateStages(stages);
  const nx = nextStage(p.checks, gs, p.stage);
  const target = nx < 0 ? stages.length : nx;
  const u = unmet(p.checks, parseSign(p.sign), gs, p.stage, target);
  let note = "";
  if (u.list.length) {
    if (!opts.force) throw new GateError(u);
    if (!opts.reason?.trim()) throw new TaskInputError("仍要放行時，請寫明原因");
    note = `（必要項目未完成仍放行：${opts.reason.trim()}）`;
  }
  const from = stages[p.stage];
  if (nx < 0) {
    await db.mechProject.update({ where: { id }, data: { status: "已完成" } });
    await addMechLog(id, `最後關卡「${from.name}」完成，專案結案${note}`, userName);
  } else {
    await db.mechProject.update({ where: { id }, data: { stage: nx, status: "進行中" } });
    await addMechLog(id, `關卡「${from.name}」完成，進入 ${stages[nx].code} ${stages[nx].name}${note}`, userName);
  }
  return getMechProject(id);
}

/** 專案用到的 PM／負責人姓名自動加入人員名單（已有就略過） */
export async function ensureMechPeople(names: (string | undefined)[]) {
  const list = [...new Set(names.map((n) => n?.trim()).filter((n): n is string => !!n))];
  if (!list.length) return;
  const have = new Set((await db.mechPerson.findMany({ where: { name: { in: list } }, select: { name: true } })).map((p) => p.name));
  const missing = list.filter((n) => !have.has(n));
  if (missing.length) await db.mechPerson.createMany({ data: missing.map((name) => ({ name })) });
}
