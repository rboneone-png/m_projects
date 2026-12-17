import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { itemsCsv, requirePerf } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  await requirePerf(user, "manager");
  const t = await db.perfTemplate.findUnique({ where: { id: (await params).id }, include: { items: { orderBy: { position: "asc" } } } });
  if (!t) throw new PermissionError("找不到這個範本", 404);
  return new Response(itemsCsv(t.items), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`評核項目-${t.name}.csv`)}` } });
});
