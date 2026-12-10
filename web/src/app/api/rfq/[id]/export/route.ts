import { withUser } from "@/lib/api";
import { requireRfq, rfqCsv } from "@/lib/rfq";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const rfq = await requireRfq(user, (await params).id);
  const name = `rfq-${rfq.title.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40)}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(rfqCsv(rfq, rfq.criteria, rfq.quotes), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rfq.csv"; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
});
