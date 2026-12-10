import "server-only";
import { db } from "@/lib/db";
import { normalizeDate, parseCsv } from "@/lib/csv";
import { DEFAULT_CRITERIA, nextCode, rfqScope } from "@/lib/rfq";

type U = { id: string; name: string; email: string };

export class RfqImportError extends Error {}

const LIMIT = 500;
const HEADERS: Record<string, string[]> = {
  code: ["RFQ編號", "編號", "code"],
  industry: ["產業"],
  customer: ["客戶"],
  title: ["專案", "專案名稱"],
  dept: ["部門"],
  evaluator: ["評估人員"],
  sales: ["業務"],
  startDate: ["開始日", "開始日期"],
  target: ["目標"],
  annualVolume: ["年用量"],
  quotePrice: ["報價(USD)", "報價（USD）", "報價"],
  cost: ["成本(USD)", "成本（USD）", "成本"],
};
const TEXT_MAX: Record<string, number> = { code: 40, industry: 60, customer: 80, title: 120, dept: 60, evaluator: 60, sales: 60, target: 200 };
const unescapeFormula = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);

/**
 * 匯入 RFQ（CSV，欄位同「匯出清單 CSV」）：
 * - RFQ編號比對：自己看得到的 RFQ 有同編號就更新（空白儲存格不動原值），沒有就新增（編號空白自動編）
 * - 新增必須有「專案」；開始日要是日期；年用量要是整數；報價、成本要是數字
 * - 有問題的列整列略過並列出原因；dryRun 只預覽，不寫入
 */
export async function importRfqs(user: U, csv: string, dryRun: boolean) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new RfqImportError("檔案是空的，或只有標題列");
  if (rows.length - 1 > LIMIT) throw new RfqImportError(`一次最多匯入 ${LIMIT} 列`);
  const head = rows[0].map((h) => h.trim());
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(HEADERS)) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) col[k] = i;
  }
  if (col.title === undefined && col.code === undefined) throw new RfqImportError("找不到「專案」或「RFQ編號」欄，請用匯出的欄位名稱");

  const scope = await rfqScope(user);
  const existing = await db.rfq.findMany({ where: scope, select: { id: true, code: true } });
  const byCode = new Map(existing.filter((r) => r.code).map((r) => [r.code!, r.id]));
  const taken = new Set((await db.rfq.findMany({ where: { code: { not: null } }, select: { code: true } })).map((r) => r.code!)); // 別人看不到的編號也不能撞
  const seen = new Set<string>();
  const errors: { row: number; message: string }[] = [];
  const todo: { id: string | null; data: Record<string, unknown> }[] = [];

  rows.slice(1).forEach((r, idx) => {
    const n = idx + 2;
    const get = (k: string) => (col[k] === undefined ? "" : unescapeFormula((r[col[k]] ?? "").trim()));
    const data: Record<string, unknown> = {};
    const fail = (m: string) => errors.push({ row: n, message: m });
    for (const k of Object.keys(TEXT_MAX)) {
      const v = get(k);
      if (v.length > TEXT_MAX[k]) return fail(`${HEADERS[k][0]}太長（最多 ${TEXT_MAX[k]} 字）`);
      if (v) data[k] = v;
    }
    const sd = get("startDate");
    if (sd) {
      const d = normalizeDate(sd);
      if (!d) return fail(`開始日「${sd}」不是日期（要像 2026-03-01）`);
      data.startDate = d;
    }
    for (const [k, int] of [["annualVolume", true], ["quotePrice", false], ["cost", false]] as const) {
      const raw = get(k).replace(/[,\s]/g, "");
      if (!raw) continue;
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || (int && !Number.isInteger(v))) return fail(`${HEADERS[k][0]}「${get(k)}」${int ? "要是 0 以上的整數" : "要是 0 以上的數字"}`);
      data[k] = v;
    }
    const code = typeof data.code === "string" ? data.code : "";
    if (code && seen.has(code)) return fail(`RFQ編號 ${code} 在檔案裡重複`);
    if (code) seen.add(code);
    const id = code ? (byCode.get(code) ?? null) : null;
    if (!id) {
      if (!data.title) return fail("新增的 RFQ 要有「專案」");
      if (code && taken.has(code)) return fail(`RFQ編號 ${code} 已被別人使用`);
    }
    todo.push({ id, data });
  });

  const created = todo.filter((t) => !t.id).length;
  const updated = todo.length - created;
  if (!dryRun) {
    for (const t of todo) {
      if (t.id) await db.rfq.update({ where: { id: t.id }, data: t.data });
      else {
        const code = typeof t.data.code === "string" && t.data.code ? t.data.code : await nextCode();
        await db.rfq.create({ data: { ...(t.data as { title: string }), code, createdById: user.id, criteria: { create: DEFAULT_CRITERIA.map((c, i) => ({ ...c, position: i })) } } });
      }
    }
  }
  return { created, updated, errors, dryRun };
}
