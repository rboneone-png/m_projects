import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { withMech } from "@/lib/mech/api";
import { exportStagesCsv, exportTemplatesCsv, importStages, importTemplates, IoError } from "@/lib/mech/configio";

// 匯出關卡或檢核模板 CSV：?type=stages｜templates（只有管理者）
export const GET = withMech(async (user, req) => {
  await requireAdmin(user);
  const type = new URL(req.url).searchParams.get("type") === "stages" ? "stages" : "templates";
  const body = type === "stages" ? await exportStagesCsv() : await exportTemplatesCsv();
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="mech-${type}.csv"` } });
});

const Body = z.object({ type: z.enum(["stages", "templates"]), csv: z.string().max(1_000_000, "檔案太大"), mode: z.enum(["replace", "append"]).default("append"), dryRun: z.boolean().default(false) }).strict();

// 匯入：關卡以代號比對（有就更新、沒有就加在最後；不會刪除或重排）；模板可「取代全部」或「新增」。dryRun 只預覽
export const POST = withMech(async (user, req) => {
  await requireAdmin(user);
  const b = Body.parse(await readJson(req));
  try {
    return NextResponse.json(b.type === "stages" ? await importStages(b.csv, b.dryRun) : await importTemplates(b.csv, b.mode, b.dryRun));
  } catch (e) {
    if (e instanceof IoError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
});
