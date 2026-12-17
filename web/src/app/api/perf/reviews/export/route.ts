import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { toCsv } from "@/lib/export";
import { computeReview, parseGrades, requirePerf } from "@/lib/perf";

// 所有評核的總表（績效管理者）
export const GET = withUser(async (user) => {
  await requirePerf(user, "manager");
  const list = await db.perfReview.findMany({ orderBy: [{ period: "desc" }, { createdAt: "desc" }], include: { template: true, scores: true } });
  const [users, items] = await Promise.all([db.user.findMany({ select: { id: true, name: true } }), db.perfItem.findMany({ select: { id: true, templateId: true, dimension: true, weight: true } })]);
  const rows = list.map((r) => {
    const c = computeReview(items.filter((i) => i.templateId === r.templateId), Object.fromEntries(r.scores.map((s) => [s.itemId, s.score])), parseGrades(r.template.grades));
    return [r.period, users.find((u) => u.id === r.employeeId)?.name ?? "", r.level, r.template.name, users.find((u) => u.id === r.raterId)?.name ?? "", r.status === "final" ? "定稿" : "評核中", `${c.scoredCount}/${c.itemCount}`, c.total ?? "", c.grade ?? ""];
  });
  return new Response(toCsv([["評核期間", "姓名", "職級", "範本", "評核主管", "狀態", "已評項目", "綜合得分", "績效等第"], ...rows]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=perf-reviews.csv" } });
});
