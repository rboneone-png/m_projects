import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { createMechProject, loadStages, nextMechCode } from "@/lib/mech/data";
import { ensureMechPeople } from "@/lib/mech/service";
import { parseProjectsCsv } from "@/lib/mech/csvio";

const Body = z.object({ csv: z.string().max(1_000_000), dryRun: z.boolean().default(false) }).strict();

// 以專案編號為準：編號已存在就更新基本欄位（不動檢核與簽核），不存在就新增（沒填編號則自動編）
export const POST = withMech(async (user, req) => {
  const { csv, dryRun } = Body.parse(await readJson(req));
  const stages = await loadStages();
  const { rows, errors } = parseProjectsCsv(csv, stages);
  if (rows.length > 500) return NextResponse.json({ error: "一次最多匯入 500 筆" }, { status: 400 });
  const existing = new Map((await db.mechProject.findMany({ select: { id: true, code: true } })).map((p) => [p.code, p.id]));
  let created = 0, updated = 0;
  if (!dryRun) {
    for (const r of rows) {
      await ensureMechPeople([r.pm, r.owner]);
      const id = r.code ? existing.get(r.code) : undefined;
      if (id) {
        await db.mechProject.update({ where: { id }, data: { name: r.name, grade: r.grade, status: r.status, pm: r.pm, owner: r.owner, start: r.start, due: r.due, note: r.note, ...(r.stage !== null ? { stage: r.stage } : {}) } });
        await db.mechLog.create({ data: { projectId: id, text: "由 CSV 匯入更新", userName: user.name } });
        updated++;
      } else {
        const p = await createMechProject({ code: r.code || (await nextMechCode()), name: r.name, grade: r.grade, pm: r.pm, owner: r.owner, start: r.start, due: r.due }, user.name);
        if (r.stage !== null || r.status !== "進行中" || r.note) await db.mechProject.update({ where: { id: p.id }, data: { status: r.status, note: r.note, ...(r.stage !== null ? { stage: r.stage } : {}) } });
        created++;
      }
    }
  } else {
    for (const r of rows) { if (r.code && existing.has(r.code)) updated++; else created++; }
  }
  return NextResponse.json({ created, updated, errors, dryRun });
});
