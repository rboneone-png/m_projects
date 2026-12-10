import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { rfqListCsv, rfqScope } from "@/lib/rfq";

// 所有看得到的 RFQ 一張表（?kind=mech｜project 同列表篩選）
export const GET = withUser(async (user, req) => {
  const kind = new URL(req.url).searchParams.get("kind");
  const where = { AND: [await rfqScope(user), kind === "mech" ? { mechProjectId: { not: null } } : kind === "project" ? { mechProjectId: null } : {}] };
  const list = await db.rfq.findMany({ where, orderBy: [{ code: "asc" }, { createdAt: "asc" }] });
  return new Response(rfqListCsv(list), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rfq-list-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
});
