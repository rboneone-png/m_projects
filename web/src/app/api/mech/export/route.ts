import { db } from "@/lib/db";
import { withMech } from "@/lib/mech/api";
import { mechScope } from "@/lib/mech/access";
import { loadStages } from "@/lib/mech/data";
import { toCsv } from "@/lib/export";
import { CHANGE_HEADERS, PROJECT_HEADERS } from "@/lib/mech/csvio";

export const GET = withMech(async (user, req) => {
  const scope = await mechScope(user); // 只匯出看得到的專案
  const type = new URL(req.url).searchParams.get("type") === "changes" ? "changes" : "projects";
  let body: string;
  if (type === "projects") {
    const [stages, ps] = await Promise.all([loadStages(), db.mechProject.findMany({ where: scope, orderBy: { code: "asc" } })]);
    body = toCsv([PROJECT_HEADERS, ...ps.map((p) => [p.code, p.name, p.grade, stages.find((s) => s.idx === p.stage)?.name ?? "", p.status, p.pm, p.owner, p.start, p.due, p.note])]);
  } else {
    const cs = await db.mechChange.findMany({ where: { project: scope }, orderBy: { no: "asc" }, include: { project: { select: { code: true, name: true } } } });
    body = toCsv([CHANGE_HEADERS, ...cs.map((c) => [c.no, c.project.code, c.project.name, c.date, c.by, c.ctype, c.content, c.reason, c.days, c.cost, c.remold, c.status, c.approver, c.adate])]);
  }
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="mech-${type}.csv"` } });
});
