import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { toCsv } from "@/lib/export";
import { computeReview, parseGrades, requirePerf, sortAndRank } from "@/lib/perf";

// 所有評核的總表（績效管理者）
export const GET = withUser(async (user) => {
  await requirePerf(user, "manager");
  const list = await db.perfReview.findMany({ orderBy: [{ period: "desc" }, { createdAt: "desc" }], include: { template: true, scores: true } });
  const [users, items] = await Promise.all([db.user.findMany({ select: { id: true, name: true } }), db.perfItem.findMany({ select: { id: true, templateId: true, dimension: true, weight: true } })]);
  const base = list.map((r) => {
    const c = computeReview(items.filter((i) => i.templateId === r.templateId), Object.fromEntries(r.scores.map((s) => [s.itemId, s.score])), parseGrades(r.template.grades));
    return { templateName: r.template.name, period: r.period, employeeName: users.find((u) => u.id === r.employeeId)?.name ?? "", level: r.level, raterName: users.find((u) => u.id === r.raterId)?.name ?? "", status: r.status, progress: `${c.scoredCount}/${c.itemCount}`, total: c.total, grade: c.grade };
  });
  // 同範本、同期間依綜合得分高到低排列（輸出也依這個順序），附名次
  const rows = sortAndRank(base, true).map((r) => [r.templateName, r.period, r.rank ?? "", r.employeeName, r.level, r.raterName, r.status === "final" ? "定稿" : "評核中", r.progress, r.total ?? "", r.grade ?? ""]);
  return new Response(toCsv([["範本", "評核期間", "名次", "姓名", "職級", "評核主管", "狀態", "已評項目", "綜合得分", "績效等第"], ...rows]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=perf-reviews.csv" } });
});
