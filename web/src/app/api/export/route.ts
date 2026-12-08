import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { allJson, allMarkdown, allTasksCsv, loadAllForExport } from "@/lib/export";
import { allScope } from "@/lib/myProjects";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

// 所有專案匯出：?format=csv｜md｜json。範圍是自己參與的專案。
export const GET = withUser(async (user, req) => {
  const q = new URL(req.url).searchParams;
  const format = q.get("format") ?? "csv";
  if (format !== "csv" && format !== "json" && format !== "md") return NextResponse.json({ error: "format 只能是 csv、json 或 md" }, { status: 400 });
  const wait = await allowAttempt(`export:${user.id}`, { max: 30, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `匯出太頻繁，${waitMessage(wait)}` }, { status: 429 });

  const ps = await loadAllForExport((await allScope(user.id, q.get("project") ?? undefined)).ids);
  const name = `all-projects-${new Date().toISOString().slice(0, 10)}.${format}`;
  const body = format === "csv" ? allTasksCsv(ps) : format === "md" ? allMarkdown(ps) : allJson(ps);
  return new Response(body, {
    headers: {
      "content-type": format === "csv" ? "text/csv; charset=utf-8" : format === "md" ? "text/markdown; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
});
