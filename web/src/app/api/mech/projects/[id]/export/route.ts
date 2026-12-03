import { db } from "@/lib/db";
import { withMech } from "@/lib/mech/api";
import { loadStages } from "@/lib/mech/data";
import { getMechProject } from "@/lib/mech/service";
import { toCsv } from "@/lib/export";

type Ctx = { params: Promise<{ id: string }> };

// 單一專案的檢核表 CSV
export const GET = withMech<Ctx>(async (_user, _req, { params }) => {
  const p = await getMechProject((await params).id);
  const [stages, checks] = await Promise.all([loadStages(), db.mechCheck.findMany({ where: { projectId: p.id }, orderBy: [{ stage: "asc" }, { order: "asc" }] })]);
  const rows = [["關卡", "群組", "檢核項目", "負責部門", "必要", "完成", "證據"], ...checks.map((c) => { const s = stages.find((x) => x.idx === c.stage); return [s ? `${s.code} ${s.name}` : String(c.stage), c.grp, c.text, c.dept, c.req ? "是" : "否", c.done ? "是" : "否", c.ev]; })];
  return new Response(toCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${encodeURIComponent(p.code)}-checklist.csv"` } });
});
