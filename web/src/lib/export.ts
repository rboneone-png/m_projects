import "server-only";
import { db } from "@/lib/db";
import { toDateOnly } from "@/lib/dates";

const STATUS: Record<string, string> = { todo: "待辦", in_progress: "進行中", done: "完成" };
const PRIORITY: Record<string, string> = { low: "低", medium: "中", high: "高" };

/** CSV 儲存格：加引號跳脫；開頭是 = + - @ 時加單引號，避免在 Excel 被當成公式執行 */
export function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: (string | number | null)[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

const iso = (d: Date) => d.toISOString();

export async function loadProjectForExport(projectId: string) {
  return db.project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      members: { include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } },
      tasks: {
        orderBy: { createdAt: "asc" },
        include: {
          assignee: { select: { name: true } },
          labels: { select: { label: { select: { name: true } } } },
          checklist: { orderBy: { position: "asc" } },
          comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
          attachments: { select: { filename: true, size: true } },
        },
      },
    },
  });
}
type Loaded = Awaited<ReturnType<typeof loadProjectForExport>>;

function tasksCsvRows(p: Loaded) {
  const rows: (string | number | null)[][] = [["標題", "狀態", "優先級", "負責人", "截止日", "預估工時", "標籤", "檢查清單", "留言數", "附件數", "建立時間", "描述"]];
  for (const t of p.tasks) {
    rows.push([
      t.title,
      STATUS[t.status] ?? t.status,
      PRIORITY[t.priority] ?? t.priority,
      t.assignee?.name ?? "",
      t.dueDate ? toDateOnly(t.dueDate) : "",
      t.estimateHours ?? "",
      t.labels.map((l) => l.label.name).sort().join("、"),
      t.checklist.length ? `${t.checklist.filter((c) => c.done).length}/${t.checklist.length}` : "",
      t.comments.length,
      t.attachments.length,
      iso(t.createdAt),
      t.description,
    ]);
  }
  return rows;
}

export const tasksCsv = (p: Loaded) => toCsv(tasksCsvRows(p));

/** 專案 Markdown：依狀態分段，每個任務一行（含檢查清單），方便貼到文件或 wiki */
export function projectMarkdown(p: Loaded) {
  const out: string[] = [`# ${p.name}`, ""];
  if (p.description.trim()) out.push(p.description.trim(), "");
  for (const [key, label] of Object.entries(STATUS)) {
    const list = p.tasks.filter((t) => t.status === key);
    out.push(`## ${label}（${list.length}）`, "");
    for (const t of list) {
      const meta = [PRIORITY[t.priority] ? `優先 ${PRIORITY[t.priority]}` : "", t.assignee?.name ?? "", t.dueDate ? `到期 ${toDateOnly(t.dueDate)}` : ""].filter(Boolean).join("，");
      out.push(`- [${t.status === "done" ? "x" : " "}] ${t.title.replace(/\n/g, " ")}${meta ? `（${meta}）` : ""}`);
      for (const c of t.checklist) out.push(`  - [${c.done ? "x" : " "}] ${c.text.replace(/\n/g, " ")}`);
    }
    out.push("");
  }
  return out.join("\n");
}

/** 專案備份：任務、留言、檢查清單、成員（不含附件檔案與 Email 以外的帳號資料） */
export function projectJson(p: Loaded) {
  return JSON.stringify(
    {
      format: "m-projects-export",
      version: 1,
      exportedAt: iso(new Date()),
      project: { name: p.name, description: p.description, createdAt: iso(p.createdAt) },
      members: p.members.map((m) => ({ name: m.user.name, email: m.user.email, role: m.role })),
      tasks: p.tasks.map((t) => ({
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        repeat: t.repeat,
        estimateHours: t.estimateHours,
        actualHours: t.actualHours,
        labels: t.labels.map((l) => l.label.name).sort(),
        assignee: t.assignee?.name ?? null,
        dueDate: t.dueDate ? toDateOnly(t.dueDate) : null,
        createdAt: iso(t.createdAt),
        checklist: t.checklist.map((c) => ({ text: c.text, done: c.done })),
        comments: t.comments.map((c) => ({ author: c.author?.name ?? null, body: c.body, createdAt: iso(c.createdAt) })),
        attachments: t.attachments.map((a) => ({ filename: a.filename, size: a.size })),
      })),
    },
    null,
    2,
  );
}

/** 「所有專案」匯出：把使用者參與的每個專案依名稱排好，逐一載入 */
export async function loadAllForExport(projectIds: string[]) {
  const list = await Promise.all(projectIds.map((id) => loadProjectForExport(id)));
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** 所有專案合成一張任務表：多一欄「專案」放在最前面 */
export function allTasksCsv(ps: Loaded[]) {
  const rows: (string | number | null)[][] = [];
  for (const p of ps) {
    const parsed = tasksCsvRows(p);
    if (rows.length === 0) rows.push(["專案", ...parsed[0]]);
    for (const r of parsed.slice(1)) rows.push([p.name, ...r]);
  }
  if (rows.length === 0) rows.push(["專案", "標題"]);
  return toCsv(rows);
}

export function allMarkdown(ps: Loaded[]) {
  return ps.map((p) => projectMarkdown(p)).join("\n---\n\n");
}

export function allJson(ps: Loaded[]) {
  return JSON.stringify({ format: "m-projects-export-all", version: 1, exportedAt: iso(new Date()), projects: ps.map((p) => JSON.parse(projectJson(p))) }, null, 2);
}
