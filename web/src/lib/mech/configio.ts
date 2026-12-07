import "server-only";
import { db } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { toCsv } from "@/lib/export";
import { ensureMechSeeded, loadStages } from "./data";

/** 關卡與檢核模板的匯入／匯出（CSV）。關卡只能新增或更新、不能刪除或重排（專案資料用關卡順序記錄）；模板可「取代全部」或「新增」。 */
export const STAGE_HEADERS = ["代號", "名稱", "關卡檢查點", "目標", "通過條件", "簽核單位", "預設天數", "前置關卡"];
export const TEMPLATE_HEADERS = ["關卡", "群組", "檢核項目", "部門", "必要", "適用等級"];
export const MAX_STAGES = 30;
export const MAX_TEMPLATES = 2000;
const LIST_SEP = "、";

export type IoResult = { created: number; updated: number; errors: { row: number; message: string }[]; dryRun: boolean };

const splitList = (s: string) => s.split(/[、,，;；\n]/).map((x) => x.trim()).filter(Boolean);

export async function exportStagesCsv() {
  const stages = await loadStages();
  const codeOf = new Map(stages.map((s) => [s.idx, s.code]));
  return toCsv([STAGE_HEADERS, ...stages.map((s) => [s.code, s.name, s.gate, s.goal, s.pass, s.signers.join(LIST_SEP), s.days, s.pre.split(",").filter(Boolean).map((n) => codeOf.get(Number(n)) ?? n).join(LIST_SEP)])]);
}

export async function exportTemplatesCsv() {
  await ensureMechSeeded();
  const [stages, tpl] = await Promise.all([loadStages(), db.mechTemplate.findMany({ orderBy: { order: "asc" } })]);
  const codeOf = new Map(stages.map((s) => [s.idx, s.code]));
  return toCsv([TEMPLATE_HEADERS, ...tpl.map((t) => [codeOf.get(t.stage) ?? String(t.stage), t.grp, t.text, t.dept, t.req ? "是" : "否", t.grades])]);
}

function table(csv: string, headers: string[], required: string[]) {
  const t = parseCsv(csv.includes("\t") && !csv.split(/\r?\n/, 1)[0].includes(",") ? csv.replace(/\t/g, ",") : csv);
  if (t.length < 2) throw new IoError("至少需要標題列與一筆資料");
  const head = t[0].map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);
  for (const r of required) if (col(r) < 0) throw new IoError(`標題列要有「${r}」欄（欄位：${headers.join("、")}）`);
  return { rows: t.slice(1), col };
}

export class IoError extends Error {}

export async function importStages(csv: string, dryRun: boolean): Promise<IoResult> {
  await ensureMechSeeded();
  const { rows, col } = table(csv, STAGE_HEADERS, ["代號", "名稱"]);
  const cell = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? "").trim() : undefined);
  const existing = await loadStages();
  const byCode = new Map(existing.map((s) => [s.code.toLowerCase(), s]));
  const res: IoResult = { created: 0, updated: 0, errors: [], dryRun };
  type Plan = { row: number; code: string; idx: number; isNew: boolean; data: { name: string; gate?: string; goal?: string; pass?: string; signers?: string[]; days?: number }; pre?: string[] };
  const plans: Plan[] = [];
  let next = (existing[existing.length - 1]?.idx ?? -1) + 1;
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2;
    const err = (message: string) => res.errors.push({ row, message });
    const code = (cell(r, "代號") ?? "").slice(0, 10);
    const name = cell(r, "名稱") ?? "";
    if (!code || !name) return err("代號與名稱都要填");
    if (name.length > 60) return err("關卡名稱最多 60 字");
    if (seen.has(code.toLowerCase())) return err(`代號「${code}」在檔案中重複`);
    seen.add(code.toLowerCase());
    const daysText = cell(r, "預設天數");
    const days = daysText ? Number(daysText) : undefined;
    if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 3650)) return err("預設天數要是 1～3650 的整數");
    const signers = cell(r, "簽核單位") !== undefined ? [...new Set(splitList(cell(r, "簽核單位")!))] : undefined;
    if (signers && (signers.length > 12 || signers.some((s) => s.length > 30))) return err("簽核單位最多 12 個、每個最多 30 字");
    for (const [k, max] of [["關卡檢查點", 60], ["目標", 500], ["通過條件", 500]] as const) if ((cell(r, k) ?? "").length > max) return err(`「${k}」最多 ${max} 字`);
    const cur = byCode.get(code.toLowerCase());
    if (!cur && next > MAX_STAGES) return err(`關卡最多 ${MAX_STAGES + 1} 個`);
    const idx = cur ? cur.idx : next++;
    plans.push({ row, code: cur?.code ?? code, idx, isNew: !cur, data: { name, gate: cell(r, "關卡檢查點"), goal: cell(r, "目標"), pass: cell(r, "通過條件"), signers, days }, pre: cell(r, "前置關卡") !== undefined ? splitList(cell(r, "前置關卡")!) : undefined });
  });
  // 前置關卡用代號指定（可指到這次新增的關卡）
  const codeIdx = new Map([...existing.map((s) => [s.code.toLowerCase(), s.idx] as const), ...plans.map((p) => [p.code.toLowerCase(), p.idx] as const)]);
  const ok: (Plan & { preText?: string })[] = [];
  for (const p of plans) {
    let preText: string | undefined;
    if (p.pre) {
      const ids: number[] = [];
      let bad = "";
      for (const c of p.pre) {
        const i = codeIdx.get(c.toLowerCase());
        if (i === undefined) bad = `前置關卡「${c}」不存在`;
        else if (i === p.idx) bad = "關卡不能以自己當前置";
        else ids.push(i);
      }
      if (bad) { res.errors.push({ row: p.row, message: bad }); continue; }
      preText = [...new Set(ids)].join(",");
    }
    ok.push({ ...p, preText });
  }
  if (!dryRun) {
    for (const p of ok) {
      const d = p.data;
      const data = { name: d.name, ...(d.gate !== undefined ? { gate: d.gate } : {}), ...(d.goal !== undefined ? { goal: d.goal } : {}), ...(d.pass !== undefined ? { pass: d.pass } : {}), ...(d.signers ? { signers: JSON.stringify(d.signers) } : {}), ...(d.days !== undefined ? { days: d.days } : {}), ...(p.preText !== undefined ? { pre: p.preText } : {}) };
      if (p.isNew) await db.mechStage.create({ data: { idx: p.idx, code: p.code, ...data } });
      else await db.mechStage.update({ where: { idx: p.idx }, data });
    }
  }
  res.created = ok.filter((p) => p.isNew).length;
  res.updated = ok.length - res.created;
  return res;
}

export async function importTemplates(csv: string, mode: "replace" | "append", dryRun: boolean): Promise<IoResult> {
  await ensureMechSeeded();
  const { rows, col } = table(csv, TEMPLATE_HEADERS, ["關卡", "檢核項目"]);
  const cell = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? "").trim() : "");
  const stages = await loadStages();
  const stageOf = (s: string) => stages.find((x) => x.code.toLowerCase() === s.toLowerCase() || x.name === s);
  const res: IoResult = { created: 0, updated: 0, errors: [], dryRun };
  const data: { stage: number; grp: string; text: string; dept: string; req: boolean; grades: string }[] = [];
  rows.forEach((r, i) => {
    const row = i + 2;
    const err = (message: string) => res.errors.push({ row, message });
    const st = stageOf(cell(r, "關卡"));
    if (!st) return err(`找不到關卡「${cell(r, "關卡")}」（請用關卡代號或名稱）`);
    const text = cell(r, "檢核項目");
    if (!text) return err("檢核項目不能是空的");
    if (text.length > 500) return err("檢核項目最多 500 字");
    if (cell(r, "群組").length > 60 || cell(r, "部門").length > 30) return err("群組最多 60 字、部門最多 30 字");
    const reqText = cell(r, "必要");
    if (reqText && !["是", "否", "y", "n", "yes", "no", "true", "false", "1", "0"].includes(reqText.toLowerCase())) return err("「必要」只能填 是 或 否");
    const grades = (cell(r, "適用等級") || "AB").toUpperCase();
    if (!/^[ABC]{1,3}$/.test(grades)) return err("適用等級只能是 A、B、C 的組合（例如 AB）");
    data.push({ stage: st.idx, grp: cell(r, "群組"), text, dept: cell(r, "部門"), req: !["否", "n", "no", "false", "0"].includes(reqText.toLowerCase()), grades });
  });
  const existing = await db.mechTemplate.count();
  if ((mode === "append" ? existing : 0) + data.length > MAX_TEMPLATES) throw new IoError(`模板最多 ${MAX_TEMPLATES} 筆`);
  if (mode === "replace" && data.length === 0) throw new IoError("沒有可匯入的有效資料列，已保留原模板");
  if (!dryRun) {
    const last = mode === "append" ? ((await db.mechTemplate.findFirst({ orderBy: { order: "desc" } }))?.order ?? 0) : 0;
    await db.$transaction([
      ...(mode === "replace" ? [db.mechTemplate.deleteMany()] : []),
      db.mechTemplate.createMany({ data: data.map((d, i) => ({ ...d, order: last + i + 1 })) }),
    ]);
  }
  res.created = data.length;
  return res;
}
