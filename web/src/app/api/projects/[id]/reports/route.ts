import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { allowAttempt, RULES, waitMessage } from "@/lib/rateLimit";
import { generateReport, parseStats, ReportError } from "@/lib/reports";
import { assertAiAllowed, consumeAiRequest } from "@/lib/aiQuota";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 300;

const shape = (r: { id: string; content: string; stats: string; periodStart: Date; periodEnd: Date; createdAt: Date; auto: boolean; kind: string; createdBy: { name: string } | null }) => ({
  id: r.id,
  content: r.content,
  stats: parseStats(r.stats),
  periodStart: r.periodStart.toISOString(),
  periodEnd: r.periodEnd.toISOString(),
  createdAt: r.createdAt.toISOString(),
  createdBy: r.createdBy?.name ?? null,
  auto: r.auto,
  kind: r.kind,
});

// 週報列表（最新 20 份）：專案成員都能看
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  const reports = await db.projectReport.findMany({
    where: { projectId: id },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { createdBy: { select: { name: true } } },
  });
  return NextResponse.json({ reports: reports.map(shape) });
});

// 產生新週報：需要編輯權限；每個專案每小時有次數上限
export const POST = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    return NextResponse.json({ error: "請在 web/.env 設定 ANTHROPIC_API_KEY" }, { status: 500 });
  // 先檢查 AI 使用權限（被禁用的人不會用掉專案的每小時次數），專案限制也通過後才計次
  await assertAiAllowed(user);
  const wait = await allowAttempt(`report:${id}`, RULES.reportProject);
  if (wait) return NextResponse.json({ error: waitMessage(wait).replace("嘗試次數過多", "週報產生太頻繁") }, { status: 429 });
  await consumeAiRequest(user);
  try {
    const r = await generateReport(id, user.id);
    return NextResponse.json(shape({ ...r, createdBy: { name: user.name } }));
  } catch (e) {
    if (e instanceof ReportError) return NextResponse.json({ error: e.message }, { status: 502 });
    throw e;
  }
});
