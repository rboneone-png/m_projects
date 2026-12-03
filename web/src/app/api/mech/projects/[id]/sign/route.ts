import { TaskInputError } from "@/lib/tasks";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { loadStages } from "@/lib/mech/data";
import { parseSign } from "@/lib/mech/gate";
import { addMechLog, getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const Body = z
  .object({
    stage: z.number().int().min(0),
    by: z.record(z.string().max(60), z.string().trim().max(60)).default({}),
    date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式要是 YYYY-MM-DD").default(""),
    note: z.string().max(500, "備註最多 500 字").default(""),
  })
  .strict();

// 某一關的簽核：每個單位填簽核人姓名（空白＝尚未簽核）、通過日期、備註
export const PUT = withMech<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const p = await getMechProject(id);
  const b = Body.parse(await readJson(req));
  const stage = (await loadStages()).find((s) => s.idx === b.stage);
  if (!stage) throw new TaskInputError("不存在的關卡");
  const by: Record<string, string> = {};
  for (const r of stage.signers) by[r] = b.by[r] ?? "";
  const sign = parseSign(p.sign);
  const before = sign[String(b.stage)]?.by ?? {};
  sign[String(b.stage)] = { by, date: b.date, note: b.note };
  await db.mechProject.update({ where: { id }, data: { sign: JSON.stringify(sign) } });
  for (const r of stage.signers) {
    if ((before[r] ?? "") !== by[r]) await addMechLog(id, `${stage.code} 簽核「${r}」：${by[r] || "（取消）"}`, user.name);
  }
  return NextResponse.json({ ok: true });
});
