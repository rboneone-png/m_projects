import { withUser } from "@/lib/api";
import { loadReview, requirePerf, reviewCsv } from "@/lib/perf";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const role = await requirePerf(user, "self");
  const d = await loadReview(user, role, (await params).id);
  return new Response(reviewCsv(d), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`績效評核-${d.employeeName}-${d.period}.csv`)}` } });
});
