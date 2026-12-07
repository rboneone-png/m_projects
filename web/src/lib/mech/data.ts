import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_STAGES, DEFAULT_TEMPLATES } from "./defaults";
import { parseSign, type GateStage } from "./gate";

/** 第一次使用時，用預設值建立關卡與檢核模板（已有資料就不動） */
export async function ensureMechSeeded() {
  if ((await db.mechStage.count()) > 0) return;
  await db.$transaction([
    db.mechStage.createMany({
      data: DEFAULT_STAGES.map((s, idx) => ({ idx, code: s.code, name: s.name, gate: s.gate, goal: s.goal, pass: s.pass, signers: JSON.stringify(s.signers) })),
    }),
    db.mechTemplate.createMany({ data: DEFAULT_TEMPLATES.map((t, order) => ({ ...t, order })) }),
  ]);
}

export async function loadStages() {
  await ensureMechSeeded();
  const rows = await db.mechStage.findMany({ orderBy: { idx: "asc" } });
  return rows.map((s) => ({ idx: s.idx, code: s.code, name: s.name, gate: s.gate, goal: s.goal, pass: s.pass, days: s.days, pre: s.pre, signers: parseSigners(s.signers) }));
}
export type StageInfo = Awaited<ReturnType<typeof loadStages>>[number];
export const asGateStages = (s: StageInfo[]): GateStage[] => s.map(({ idx, code, name, signers }) => ({ idx, code, name, signers }));

function parseSigners(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** 依等級複製模板成專案自己的檢核項目；已完成關卡之前的項目一律視為未做（新專案從第一個有項目的關卡開始） */
export async function createMechProject(input: { code: string; name: string; grade: string; pm: string; owner: string; start: string; due: string }, userName: string, createdById?: string) {
  await ensureMechSeeded();
  const tpl = await db.mechTemplate.findMany({ where: { grades: { contains: input.grade } }, orderBy: { order: "asc" } });
  const first = tpl.length ? Math.min(...tpl.map((t) => t.stage)) : 0;
  return db.mechProject.create({
    data: {
      ...input,
      createdById: createdById ?? null,
      stage: first,
      checks: { create: tpl.map((t, order) => ({ stage: t.stage, grp: t.grp, text: t.text, dept: t.dept, req: t.req, order })) },
      logs: { create: { text: "建立專案", userName } },
    },
  });
}

export async function nextMechCode(now = new Date()) {
  const year = now.getFullYear();
  const rows = await db.mechProject.findMany({ where: { code: { startsWith: `P${year}-` } }, select: { code: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(/(\d+)$/.exec(r.code)?.[1] ?? 0)), 0);
  return `P${year}-${String(max + 1).padStart(3, "0")}`;
}

export { parseSign };
