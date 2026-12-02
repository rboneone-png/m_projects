// CSV 解析與任務匯入的欄位整理（純函式，前後端與測試共用）

/** 解析 CSV：支援引號、引號內的逗號與換行、"" 跳脫、CRLF／LF、開頭的 BOM。空白行略過。 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    cell = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
}

export const IMPORT_LIMITS = { rows: 500, title: 200, description: 10_000, labelName: 30, labelsPerTask: 5, csvChars: 1_000_000 };

export type ImportTask = {
  title: string;
  description: string;
  status: "todo" | "in_progress" | "done";
  priority: "low" | "medium" | "high";
  assigneeId: string | null;
  dueDate: string | null; // YYYY-MM-DD
  labels: string[];
  estimateHours: number | null;
};
export type ImportResult = { tasks: ImportTask[]; errors: { row: number; message: string }[]; warnings: { row: number; message: string }[] };

const HEADERS: Record<string, string[]> = {
  title: ["標題", "名稱", "任務", "title", "name"],
  status: ["狀態", "status"],
  priority: ["優先級", "優先", "priority"],
  assignee: ["負責人", "assignee", "owner"],
  due: ["截止日", "到期日", "due", "duedate", "due date"],
  estimate: ["預估工時", "預估", "estimate", "hours"],
  labels: ["標籤", "labels", "label"],
  description: ["描述", "說明", "description"],
};
const STATUS: Record<string, ImportTask["status"]> = { 待辦: "todo", 進行中: "in_progress", 完成: "done", 已完成: "done", todo: "todo", in_progress: "in_progress", "in progress": "in_progress", done: "done" };
const PRIORITY: Record<string, ImportTask["priority"]> = { 低: "low", 中: "medium", 高: "high", low: "low", medium: "medium", high: "high" };

/** 匯出時為了防公式注入加的單引號，匯入時拿掉 */
const unescapeFormula = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);

/** "2027-3-5"、"2027/03/05"、"2027-03-05" → "2027-03-05"；不合法回 null */
export function normalizeDate(s: string): string | null {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

/**
 * 把 CSV 列轉成任務。第一列必須是標題列（至少要有「標題」欄）。
 * 有問題的列放進 errors（該列略過）；可以容忍的問題（找不到負責人、標籤太多）放進 warnings（照常匯入）。
 */
export function parseTaskRows(rows: string[][], members: { id: string; name: string; email?: string }[]): ImportResult {
  const out: ImportResult = { tasks: [], errors: [], warnings: [] };
  if (!rows.length) return { ...out, errors: [{ row: 0, message: "檔案是空的" }] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (k: keyof typeof HEADERS) => head.findIndex((h) => HEADERS[k].includes(h));
  const idx = Object.fromEntries((Object.keys(HEADERS) as (keyof typeof HEADERS)[]).map((k) => [k, col(k)])) as Record<keyof typeof HEADERS, number>;
  if (idx.title < 0) return { ...out, errors: [{ row: 1, message: "第一列要是標題列，而且至少要有「標題」欄" }] };
  if (rows.length - 1 > IMPORT_LIMITS.rows) return { ...out, errors: [{ row: 0, message: `一次最多匯入 ${IMPORT_LIMITS.rows} 筆任務` }] };

  const get = (r: string[], k: keyof typeof HEADERS) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
  for (const [i, r] of rows.slice(1).entries()) {
    const row = i + 2; // 對照試算表的列號（第 1 列是標題）
    const title = unescapeFormula(get(r, "title"));
    if (!title) {
      out.errors.push({ row, message: "標題是空的" });
      continue;
    }
    if (title.length > IMPORT_LIMITS.title) {
      out.errors.push({ row, message: `標題超過 ${IMPORT_LIMITS.title} 字` });
      continue;
    }
    const description = unescapeFormula(idx.description >= 0 ? (r[idx.description] ?? "") : "");
    if (description.length > IMPORT_LIMITS.description) {
      out.errors.push({ row, message: `描述超過 ${IMPORT_LIMITS.description} 字` });
      continue;
    }
    const statusRaw = get(r, "status");
    const status = statusRaw ? STATUS[statusRaw.toLowerCase()] : "todo";
    if (!status) {
      out.errors.push({ row, message: `看不懂的狀態「${statusRaw}」（可用：待辦、進行中、完成）` });
      continue;
    }
    const prioRaw = get(r, "priority");
    const priority = prioRaw ? PRIORITY[prioRaw.toLowerCase()] : "medium";
    if (!priority) {
      out.errors.push({ row, message: `看不懂的優先級「${prioRaw}」（可用：低、中、高）` });
      continue;
    }
    const dueRaw = get(r, "due");
    const dueDate = dueRaw ? normalizeDate(dueRaw) : null;
    if (dueRaw && !dueDate) {
      out.errors.push({ row, message: `看不懂的截止日「${dueRaw}」（格式：2027-03-05）` });
      continue;
    }
    const estRaw = get(r, "estimate");
    const estimateHours = estRaw ? Number(estRaw) : null;
    if (estimateHours !== null && !(Number.isFinite(estimateHours) && estimateHours > 0 && estimateHours <= 1000)) {
      out.errors.push({ row, message: `看不懂的預估工時「${estRaw}」（要是 0 到 1000 之間的數字，單位小時）` });
      continue;
    }
    const who = get(r, "assignee");
    let assigneeId: string | null = null;
    if (who) {
      const hit = members.find((m) => m.name === who || (m.email && m.email.toLowerCase() === who.toLowerCase()));
      if (hit) assigneeId = hit.id;
      else out.warnings.push({ row, message: `找不到成員「${who}」，這筆會不指派` });
    }
    let labels = [...new Set(get(r, "labels").split(/[、,;；]/).map((l) => l.trim()).filter(Boolean))];
    if (labels.some((l) => l.length > IMPORT_LIMITS.labelName)) {
      out.errors.push({ row, message: `標籤名稱最多 ${IMPORT_LIMITS.labelName} 字` });
      continue;
    }
    if (labels.length > IMPORT_LIMITS.labelsPerTask) {
      out.warnings.push({ row, message: `標籤超過 ${IMPORT_LIMITS.labelsPerTask} 個，只取前 ${IMPORT_LIMITS.labelsPerTask} 個` });
      labels = labels.slice(0, IMPORT_LIMITS.labelsPerTask);
    }
    out.tasks.push({ title, description, status, priority, assigneeId, dueDate, labels, estimateHours: estimateHours === null ? null : Math.round(estimateHours * 100) / 100 });
  }
  return out;
}
