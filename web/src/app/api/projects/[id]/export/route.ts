import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { loadProjectForExport, projectJson, projectMarkdown, tasksCsv } from "@/lib/export";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

type Ctx = { params: Promise<{ id: string }> };

// 匯出：?format=csv（任務表格，可用 Excel 開）｜json（含留言與檢查清單的完整備份）。專案成員都能匯出。
export const GET = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  const format = new URL(req.url).searchParams.get("format") ?? "csv";
  if (format !== "csv" && format !== "json" && format !== "md") return NextResponse.json({ error: "format 只能是 csv、json 或 md" }, { status: 400 });
  const wait = await allowAttempt(`export:${user.id}`, { max: 30, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `匯出太頻繁，${waitMessage(wait)}` }, { status: 429 });

  const p = await loadProjectForExport(id);
  const day = new Date().toISOString().slice(0, 10);
  const name = `${p.name.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40) || "project"}-${day}.${format}`;
  const body = format === "csv" ? tasksCsv(p) : format === "md" ? projectMarkdown(p) : projectJson(p);
  return new Response(body, {
    headers: {
      "content-type": format === "csv" ? "text/csv; charset=utf-8" : format === "md" ? "text/markdown; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="export.${format}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
});
