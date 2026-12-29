import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { mechScope } from "@/lib/mech/access";
import { PermissionError } from "@/lib/permissions";
import { toCsv } from "@/lib/export";

type U = { id: string; name: string; email: string };

/** 看得到的 RFQ：管理者全部；其他人是自己建立的，或掛在自己是成員的一般專案、自己看得到的機構專案 */
export async function rfqScope(user: U): Promise<Prisma.RfqWhereInput> {
  if (await isAdmin(user)) return {};
  const [mine, mech] = await Promise.all([
    db.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } }),
    db.mechProject.findMany({ where: await mechScope(user), select: { id: true } }),
  ]);
  return { OR: [{ createdById: user.id }, { projectId: { in: mine.map((m) => m.projectId) } }, { mechProjectId: { in: mech.map((m) => m.id) } }] };
}

export async function requireRfq(user: U, id: string) {
  const rfq = await db.rfq.findFirst({ where: { AND: [{ id }, await rfqScope(user)] }, include: { criteria: { orderBy: { position: "asc" } }, quotes: { orderBy: { createdAt: "asc" } }, images: { orderBy: { createdAt: "asc" }, select: { id: true, filename: true } }, files: { orderBy: { createdAt: "asc" }, select: { id: true, filename: true, size: true } } } });
  if (!rfq) throw new PermissionError("找不到這張 RFQ", 404);
  return rfq;
}

/** 能不能修改這張 RFQ：管理者、建立者、掛在一般專案時是該專案的編輯者以上、掛在機構專案時（看得到就是相關人員）；只是檢視者只能看 */
export async function canEditRfq(user: U, rfq: { createdById: string | null; projectId: string | null }): Promise<boolean> {
  if (rfq.createdById === user.id || (await isAdmin(user))) return true;
  if (rfq.projectId) {
    const m = await db.projectMember.findFirst({ where: { userId: user.id, projectId: rfq.projectId }, select: { role: true } });
    return !!m && m.role !== "viewer";
  }
  return true;
}

/** 看得到，而且有編輯權限；只能看的人回 403 */
export async function requireRfqEdit(user: U, id: string) {
  const rfq = await requireRfq(user, id);
  if (!(await canEditRfq(user, rfq))) throw new PermissionError("你只有檢視權限，不能修改這張 RFQ", 403);
  return rfq;
}

/** 掛上去的專案是否是這個人能掛的（一般專案要是成員、機構專案要看得到） */
export async function checkLink(user: U, projectId?: string | null, mechProjectId?: string | null) {
  if (projectId && !(await db.projectMember.findFirst({ where: { userId: user.id, projectId }, select: { userId: true } }))) throw new PermissionError("找不到這個專案", 404);
  if (mechProjectId && !(await db.mechProject.findFirst({ where: { AND: [{ id: mechProjectId }, await mechScope(user)] }, select: { id: true } }))) throw new PermissionError("找不到這個專案", 404);
}

export const DEFAULT_CRITERIA = [
  { name: "價格", weight: 40, type: "price" },
  { name: "交期", weight: 20, type: "lead" },
  { name: "品質", weight: 30, type: "manual" },
  { name: "服務", weight: 10, type: "manual" },
];

type Criterion = { id: string; name: string; weight: number; type: string };
type Quote = { id: string; vendor: string; price: number | null; leadDays: number | null; scores: string };

export const parseScores = (s: string): Record<string, number> => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
};

/**
 * 評分（每項 0–10，總分換算成 0–100）：
 * - 價格：最低價 ÷ 該家報價 × 10；交期：最短交期 ÷ 該家交期 × 10（交期 0 天算滿分）
 * - 人工項目：直接用填的 0–10 分，沒填算 0
 * - 該家沒填價格／交期，那一項算 0
 * 總分 = Σ(權重 × 分數) ÷ Σ權重 × 10；權重總和是 0 時總分是 0。
 */
export function scoreQuotes(criteria: Criterion[], quotes: Quote[]) {
  const prices = quotes.map((q) => q.price).filter((p): p is number => p != null && p > 0);
  const leads = quotes.map((q) => q.leadDays).filter((d): d is number => d != null && d >= 0);
  const minPrice = prices.length ? Math.min(...prices) : null;
  const minLead = leads.length ? Math.min(...leads) : null;
  const totalWeight = criteria.reduce((n, c) => n + c.weight, 0);
  const rows = quotes.map((q) => {
    const manual = parseScores(q.scores);
    const per: Record<string, number> = {};
    for (const c of criteria) {
      let s = 0;
      if (c.type === "price") s = q.price != null && q.price > 0 && minPrice != null ? (minPrice / q.price) * 10 : 0;
      else if (c.type === "lead") s = q.leadDays == null || minLead == null ? 0 : q.leadDays === 0 ? 10 : (minLead / q.leadDays) * 10;
      else s = Math.min(10, Math.max(0, Number(manual[c.id]) || 0));
      per[c.id] = Math.round(s * 100) / 100;
    }
    const total = totalWeight > 0 ? Math.round((criteria.reduce((n, c) => n + c.weight * per[c.id], 0) / totalWeight) * 10 * 10) / 10 : 0;
    return { id: q.id, per, total };
  });
  // 排名：分數高的在前；同分並列同一名次
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  return rows.map((r) => ({ ...r, rank: sorted.findIndex((x) => x.total === r.total) + 1 }));
}

export function rfqCsv(rfq: { title: string }, criteria: Criterion[], quotes: (Quote & { currency: string; note: string })[]) {
  const scored = scoreQuotes(criteria, quotes);
  const rows: (string | number | null)[][] = [["名次", "供應商", "報價", "幣別", "交期（天）", ...criteria.map((c) => `${c.name}（權重 ${c.weight}）`), "總分", "備註"]];
  for (const q of [...quotes].sort((a, b) => scored.find((s) => s.id === a.id)!.rank - scored.find((s) => s.id === b.id)!.rank)) {
    const s = scored.find((x) => x.id === q.id)!;
    rows.push([s.rank, q.vendor, q.price, q.currency, q.leadDays, ...criteria.map((c) => s.per[c.id]), s.total, q.note]);
  }
  return toCsv(rows);
}

/** 新增 RFQ 時可以掛的專案：自己是成員的一般專案、自己看得到的機構專案 */
export async function rfqOptions(user: U) {
  const [ps, ms, users, used] = await Promise.all([
    db.projectMember.findMany({ where: { userId: user.id }, select: { project: { select: { id: true, name: true } } } }),
    db.mechProject.findMany({ where: await mechScope(user), select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    db.user.findMany({ select: { name: true, jobFunction: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    db.rfq.findMany({ where: await rfqScope(user), select: { evaluator: true, sales: true } }),
  ]);
  // 評估人員／業務的候選：使用者清單（管理 → 使用者）＋這些欄位以前輸入過的名字（匯入或手打的也留著）
  const people = new Map<string, string>(users.map((u) => [u.name, u.jobFunction ?? ""]));
  for (const r of used) for (const n of [r.evaluator, r.sales]) if (n && !people.has(n)) people.set(n, "");
  return {
    projects: ps.map((p) => p.project).sort((a, b) => a.name.localeCompare(b.name)),
    mechProjects: ms.map((m) => ({ id: m.id, name: `${m.code} ${m.name}` })),
    people: [...people.entries()].map(([name, job]) => ({ name, job })),
  };
}

/** 毛利率（%）＝ (報價 − 成本) ÷ 報價；報價或成本沒填、報價是 0 時是 null */
export const margin = (price: number | null, cost: number | null) => (price == null || cost == null || price <= 0 ? null : Math.round(((price - cost) / price) * 1000) / 10);

/** 下一個 RFQ編號：RFQ-年-三位序號（找目前同年最大的號碼 +1） */
export async function nextCode(now = new Date()) {
  const prefix = `RFQ-${now.getFullYear()}-`;
  const rows = await db.rfq.findMany({ where: { code: { startsWith: prefix } }, select: { code: true } });
  const max = rows.reduce((n, r) => Math.max(n, Number(r.code!.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** 列表匯出：欄位和 RFQ 表頭一致（RFQ編號、產業、客戶、專案、部門、評估人員、業務、開始日、目標、年用量、報價(USD)、成本(USD)）＋毛利率、狀態 */
export function rfqListCsv(rows: { code: string | null; industry: string; customer: string; title: string; dept: string; evaluator: string; sales: string; startDate: string; target: string; annualVolume: number | null; quotePrice: number | null; cost: number | null; status: string }[]) {
  const ST: Record<string, string> = { open: "詢價中", awarded: "已決標", closed: "已結案" };
  return toCsv([
    ["RFQ編號", "產業", "客戶", "專案", "部門", "評估人員", "業務", "開始日", "目標", "年用量", "報價(USD)", "成本(USD)", "毛利率(%)", "狀態"],
    ...rows.map((r) => [r.code ?? "", r.industry, r.customer, r.title, r.dept, r.evaluator, r.sales, r.startDate, r.target, r.annualVolume, r.quotePrice, r.cost, margin(r.quotePrice, r.cost), ST[r.status] ?? r.status]),
  ]);
}

/** 每張 RFQ 最多幾張圖片 */
export const RFQ_IMAGE_LIMIT = 8;
export const RFQ_FILE_LIMIT = 30;
