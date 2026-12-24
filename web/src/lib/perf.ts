import "server-only";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";
import { toCsv } from "@/lib/export";
import { parseCsv } from "@/lib/csv";

export const PERF_ROLES = ["self", "rater", "manager"] as const;
export type PerfRole = (typeof PERF_ROLES)[number];
export const PERF_ROLE_LABEL: Record<PerfRole | "admin", string> = { self: "僅看自己的結果", rater: "評核人", manager: "績效管理者", admin: "全站管理者" };
const RANK = { self: 1, rater: 2, manager: 3, admin: 4 } as const;
type Eff = keyof typeof RANK;

type U = { id: string; email: string };

/** 這個人在績效管理的有效權限；null＝沒有權限（連入口都看不到）。全站管理者一律最高 */
export async function perfRole(user: U): Promise<Eff | null> {
  if (await isAdmin(user)) return "admin";
  const row = await db.perfAccess.findUnique({ where: { userId: user.id } });
  return row && (PERF_ROLES as readonly string[]).includes(row.role) ? (row.role as PerfRole) : null;
}

/** 沒權限當作頁面不存在（404）；權限不夠回 403 */
export async function requirePerf(user: U, min: Eff): Promise<Eff> {
  const r = await perfRole(user);
  if (!r) throw new PermissionError("找不到頁面", 404);
  if (RANK[r] < RANK[min]) throw new PermissionError("你沒有這個操作的權限", 403);
  return r;
}
export const isMgr = (r: Eff | null) => !!r && RANK[r] >= RANK.manager;

/** 看得到的評核：管理者全部；其他人＝自己定稿的結果＋被指派給自己評的 */
export function reviewScope(user: U, r: Eff) {
  if (isMgr(r)) return {};
  return { OR: [{ employeeId: user.id, status: "final" }, ...(r === "rater" ? [{ raterId: user.id }] : [])] };
}

export type Grade = { min: number; label: string };
export function parseGrades(s: string): Grade[] {
  try {
    const a = JSON.parse(s);
    if (Array.isArray(a)) return a.filter((g) => typeof g?.min === "number" && typeof g?.label === "string").sort((x, y) => x.min - y.min);
  } catch {
    // 壞掉的資料當作沒有等第
  }
  return [];
}
export const gradeOf = (total: number, grades: Grade[]) => [...grades].reverse().find((g) => total >= g.min)?.label ?? "-";

type ItemLite = { id: string; dimension: string; weight: number };
/** 計算：得分＝佔比×分數/5；總分＝得分合計×100（滿分 100）；有項目沒評分就不給總分／等第（和原 Excel 一樣）；構面達成率＝構面得分/構面佔比 */
export function computeReview(items: ItemLite[], scores: Record<string, number>, grades: Grade[]) {
  const scored = items.filter((i) => scores[i.id] != null);
  const earned = scored.reduce((n, i) => n + (i.weight * scores[i.id]) / 5, 0);
  const complete = items.length > 0 && scored.length === items.length;
  const total = complete ? Math.round(earned * 100 * 100) / 100 : null;
  const dims = [...new Set(items.map((i) => i.dimension))].map((name) => {
    const its = items.filter((i) => i.dimension === name);
    const weight = its.reduce((n, i) => n + i.weight, 0);
    const score = its.reduce((n, i) => n + (scores[i.id] != null ? (i.weight * scores[i.id]) / 5 : 0), 0);
    const done = its.every((i) => scores[i.id] != null);
    return { name, weight, score, rate: done && weight > 0 ? score / weight : null };
  });
  const weightSum = items.reduce((n, i) => n + i.weight, 0);
  return { total, grade: total == null ? null : gradeOf(total, grades), earned, scoredCount: scored.length, itemCount: items.length, weightSum, weightOk: Math.abs(weightSum - 1) < 0.00005, dims };
}

// ---- 評核項目 CSV 匯出／匯入 ----
export const ITEM_HEADERS = ["評核構面", "評核項目", "佔比(%)", "評核標準說明", "資料來源", "評核人", "5分標準（優）", "3分標準（符合）", "1分標準（差）"];
type ItemRow = { dimension: string; name: string; weight: number; criteria: string; source: string; rater: string; std5: string; std3: string; std1: string };
export const pct = (w: number) => Math.round(w * 100 * 10000) / 10000;
export function itemsCsv(items: (ItemRow & { position?: number })[]) {
  return toCsv([ITEM_HEADERS, ...items.map((i) => [i.dimension, i.name, pct(i.weight), i.criteria, i.source, i.rater, i.std5, i.std3, i.std1])]);
}

const ALIAS: Record<string, string[]> = {
  dimension: ["評核構面", "構面"],
  name: ["評核項目", "項目"],
  weight: ["佔比(%)", "佔比（%）", "佔比", "weight"],
  criteria: ["評核標準說明", "標準說明", "說明"],
  source: ["資料來源"],
  rater: ["評核人"],
  std5: ["5分標準（優）", "5分標準(優)", "5分標準", "5分"],
  std3: ["3分標準（符合）", "3分標準(符合)", "3分標準", "3分"],
  std1: ["1分標準（差）", "1分標準(差)", "1分標準", "1分"],
};
export const ITEM_LIMIT = 200;
export type ParsedItem = Partial<ItemRow> & { dimension: string; name: string; weight: number };
export class PerfImportError extends Error {}
const unescapeFormula = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);

/** 解析評核項目 CSV（欄位同匯出）；回傳可匯入的項目與有問題的列。佔比是 %（5 或 5%）；構面、項目、佔比必填 */
export function parseItemsCsv(csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new PerfImportError("檔案是空的，或只有標題列");
  if (rows.length - 1 > ITEM_LIMIT) throw new PerfImportError(`一次最多匯入 ${ITEM_LIMIT} 個項目`);
  const head = rows[0].map((h) => h.trim());
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(ALIAS)) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) col[k] = i;
  }
  for (const k of ["dimension", "name", "weight"]) if (col[k] === undefined) throw new PerfImportError(`找不到「${ALIAS[k][0]}」欄，請用匯出的欄位名稱`);
  const get = (r: string[], k: string) => (col[k] === undefined ? "" : unescapeFormula((r[col[k]] ?? "").trim()));
  // 檔案裡有這一欄就照檔案（空白＝清空）；沒有這一欄就不動原值
  const text = (r: string[], k: string) => (col[k] === undefined ? {} : { [k]: get(r, k).slice(0, 500) });
  const items: ParsedItem[] = [];
  const errors: { row: number; message: string }[] = [];
  const seen = new Set<string>();
  rows.slice(1).forEach((r, idx) => {
    const row = idx + 2;
    const dimension = get(r, "dimension"), name = get(r, "name");
    if (!dimension || !name) return errors.push({ row, message: "構面與項目都要填" });
    const w = Number(get(r, "weight").replace(/%$/, ""));
    if (!Number.isFinite(w) || w < 0 || w > 100) return errors.push({ row, message: "佔比要是 0～100 的數字（%）" });
    const key = `${dimension}\u0000${name}`;
    if (seen.has(key)) return errors.push({ row, message: `「${dimension}／${name}」在檔案裡重複` });
    seen.add(key);
    items.push({ dimension: dimension.slice(0, 60), name: name.slice(0, 100), weight: w / 100, ...["criteria", "source", "rater", "std5", "std3", "std1"].reduce((a, k) => ({ ...a, ...text(r, k) }), {}) });
  });
  return { items, errors };
}

// ---- 評核詳情（API 與頁面共用）----
export async function loadReview(user: U, role: Eff, id: string) {
  const review = await db.perfReview.findFirst({ where: { id, ...reviewScope(user, role) }, include: { template: true, scores: true } });
  if (!review) throw new PermissionError("找不到這份評核", 404);
  const [items, users] = await Promise.all([
    db.perfItem.findMany({ where: { templateId: review.templateId }, orderBy: { position: "asc" } }),
    db.user.findMany({ where: { id: { in: [review.employeeId, review.raterId ?? ""] } }, select: { id: true, name: true } }),
  ]);
  const map: Record<string, number> = Object.fromEntries(review.scores.map((s) => [s.itemId, s.score]));
  const grades = parseGrades(review.template.grades);
  const mgr = isMgr(role);
  return {
    id: review.id, templateId: review.templateId, templateName: review.template.name,
    employeeId: review.employeeId, employeeName: users.find((u) => u.id === review.employeeId)?.name ?? "（已刪除的使用者）",
    raterId: review.raterId, raterName: users.find((u) => u.id === review.raterId)?.name ?? null,
    level: review.level, period: review.period, comment: review.comment, status: review.status,
    items: items.map((i) => ({ id: i.id, dimension: i.dimension, name: i.name, weight: i.weight, criteria: i.criteria, source: i.source, rater: i.rater, std5: i.std5, std3: i.std3, std1: i.std1, score: map[i.id] ?? null })),
    grades, computed: computeReview(items, map, grades),
    canScore: review.status !== "final" && (mgr || (role === "rater" && review.raterId === user.id)),
    canManage: mgr,
  };
}
export type ReviewDetail = Awaited<ReturnType<typeof loadReview>>;

export function reviewCsv(d: ReviewDetail) {
  const c = d.computed;
  const head: (string | number | null)[][] = [
    ["姓名", d.employeeName, "職級", d.level, "評核期間", d.period, "範本", d.templateName],
    ["綜合得分（滿分100）", c.total ?? "尚有未評分項目", "績效等第", c.grade ?? "-", "狀態", d.status === "final" ? "定稿" : "評核中", "評核主管", d.raterName ?? ""],
    [],
    ["評核構面", "評核項目", "佔比(%)", "評分(1-5)", "得分(%)", "評核標準說明", "資料來源", "評核人"],
  ];
  const rows = d.items.map((i) => [i.dimension, i.name, pct(i.weight), i.score, i.score == null ? "" : Math.round(((i.weight * i.score) / 5) * 100 * 100) / 100, i.criteria, i.source, i.rater]);
  const dims = [[], ["構面彙總", "佔比(%)", "得分(%)", "達成率(%)"], ...c.dims.map((x) => [x.name, pct(x.weight), Math.round(x.score * 100 * 100) / 100, x.rate == null ? "" : Math.round(x.rate * 1000) / 10])];
  return toCsv([...head, ...rows, ...dims, [], ["主管評語", d.comment]]);
}

/**
 * 排序與名次：同範本、同評核期間的人放在一起，綜合得分高的在前（沒有總分的排最後，依姓名）；
 * 名次＝得分比你高的人數＋1（同分同名次，例如 1、2、2、4）。withRank＝false 時不給名次（只有績效管理者看得到名次，避免洩漏別人的成績）
 */
/** 名次只計「已定稿」的評核（草稿分數還會變，不參與排名）；未定稿的 rank 為 null */
export function sortAndRank<T extends { templateName: string; period: string; total: number | null; employeeName: string; status: string }>(rows: T[], withRank: boolean): (T & { rank: number | null })[] {
  const sorted = [...rows].sort(
    (a, b) =>
      a.templateName.localeCompare(b.templateName, "zh-Hant") ||
      b.period.localeCompare(a.period, "zh-Hant") ||
      (b.total ?? -1) - (a.total ?? -1) ||
      a.employeeName.localeCompare(b.employeeName, "zh-Hant"),
  );
  return sorted.map((r) => ({
    ...r,
    rank:
      withRank && r.status === "final" && r.total != null
        ? 1 + sorted.filter((x) => x.status === "final" && x.templateName === r.templateName && x.period === r.period && x.total != null && x.total > r.total!).length
        : null,
  }));
}
