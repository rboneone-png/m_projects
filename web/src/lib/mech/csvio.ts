import { parseCsv } from "@/lib/csv";
import { GRADES, STATUSES } from "./gate";

export const PROJECT_HEADERS = ["專案編號", "專案名稱", "等級", "階段", "狀態", "PM", "負責人", "開始日", "預計完成日", "備註"];
export const CHANGE_HEADERS = ["變更單號", "專案編號", "專案名稱", "提出日", "提出者", "類型", "內容", "原因", "時程影響(天)", "成本影響(元)", "需修模", "狀態", "核准者", "核准日"];

export type ImportProject = { code: string; name: string; grade: string; stage: number | null; status: string; pm: string; owner: string; start: string; due: string; note: string };
export type ImportParsed = { rows: ImportProject[]; errors: { row: number; message: string }[] };

const ALIAS: Record<string, string[]> = {
  code: ["專案編號", "編號", "code"],
  name: ["專案名稱", "名稱", "name"],
  grade: ["等級", "grade"],
  stage: ["階段", "關卡", "stage"],
  status: ["狀態", "status"],
  pm: ["pm", "專案經理"],
  owner: ["負責人", "owner"],
  start: ["開始日", "開始", "start"],
  due: ["預計完成日", "完成日", "交期", "due"],
  note: ["備註", "note"],
};
const norm = (s: string) => s.trim().toLowerCase();
const DATE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
export function normDate(v: string): string | null {
  const s = v.trim();
  if (!s) return "";
  const m = DATE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 解析專案 CSV／TSV。stages 用來把「階段」欄（名稱、代號或 G 編號）對到關卡 idx。 */
export function parseProjectsCsv(input: string, stages: { idx: number; code: string; name: string }[]): ImportParsed {
  const text = input.includes("\t") && !input.split(/\r?\n/, 1)[0].includes(",") ? input.replace(/\t/g, ",") : input;
  const table = parseCsv(text);
  const errors: ImportParsed["errors"] = [];
  if (table.length < 2) return { rows: [], errors: [{ row: 0, message: "至少需要標題列與一筆資料" }] };
  const head = table[0].map(norm);
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(ALIAS)) col[k] = head.findIndex((h) => names.map(norm).includes(h));
  if (col.name < 0) return { rows: [], errors: [{ row: 1, message: "找不到「專案名稱」欄" }] };
  const rows: ImportProject[] = [];
  const seen = new Set<string>();
  table.slice(1).forEach((r, i) => {
    const row = i + 2;
    const get = (k: string) => (col[k] >= 0 ? (r[col[k]] ?? "").trim() : "");
    const name = get("name");
    if (!name) return errors.push({ row, message: "專案名稱是空的" });
    const grade = get("grade").toUpperCase() || "B";
    if (!(GRADES as readonly string[]).includes(grade)) return errors.push({ row, message: `等級要是 A / B / C（${get("grade")}）` });
    const status = get("status") || "進行中";
    if (!(STATUSES as readonly string[]).includes(status)) return errors.push({ row, message: `狀態不認識：${status}` });
    const start = normDate(get("start")), due = normDate(get("due"));
    if (start === null || due === null) return errors.push({ row, message: "日期格式要是 YYYY-MM-DD" });
    const st = get("stage");
    let stage: number | null = null;
    if (st) {
      const hit = stages.find((s) => s.name === st || s.code.toLowerCase() === st.toLowerCase() || `${s.code} ${s.name}` === st);
      if (!hit) return errors.push({ row, message: `階段不認識：${st}` });
      stage = hit.idx;
    }
    const code = get("code");
    if (code && seen.has(code)) return errors.push({ row, message: `專案編號重複：${code}` });
    if (code) seen.add(code);
    rows.push({ code, name: name.slice(0, 200), grade, stage, status, pm: get("pm").slice(0, 60), owner: get("owner").slice(0, 60), start, due, note: get("note").slice(0, 2000) });
  });
  return { rows, errors };
}
