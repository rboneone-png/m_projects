import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { TaskInputError } from "@/lib/tasks";
import { withMech } from "@/lib/mech/api";
import { findCycle } from "@/lib/mech/plan";
import { getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const date = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式要是 YYYY-MM-DD");
const Body = z
  .object({
    tasks: z
      .array(
        z.object({
          id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "項目 id 格式不對"),
          name: z.string().trim().min(1, "工作項目名稱不能是空的").max(200),
          s: date.default(""),
          e: date.default(""),
          owner: z.string().trim().max(60).default(""),
          done: z.boolean().default(false),
          pre: z.array(z.string()).default([]),
        }),
      )
      .max(200, "工作項目最多 200 個"),
  })
  .strict();

// 整份工作項目清單一次存（順序就是 order）；前置項目不能形成循環，結束日不能早於開始日
export const PUT = withMech<Ctx>(async (_user, req, { params }) => {
  const { id } = await params;
  await getMechProject(id);
  const { tasks } = Body.parse(await readJson(req));
  const ids = new Set(tasks.map((t) => t.id));
  if (ids.size !== tasks.length) throw new TaskInputError("工作項目 id 重複");
  for (const t of tasks) {
    if (t.s && t.e && t.e < t.s) throw new TaskInputError(`「${t.name}」的結束日不能早於開始日`);
    t.pre = [...new Set(t.pre.filter((p) => ids.has(p) && p !== t.id))];
  }
  if (findCycle(tasks)) throw new TaskInputError("前置項目形成了循環，請調整");
  // id 是全站唯一的主鍵：別的專案已用的 id 不能搶
  const clash = await db.mechTask.findFirst({ where: { id: { in: [...ids] }, projectId: { not: id } }, select: { id: true } });
  if (clash) throw new TaskInputError("工作項目 id 衝突，請重新整理頁面再試");
  await db.$transaction([
    db.mechTask.deleteMany({ where: { projectId: id } }),
    db.mechTask.createMany({ data: tasks.map((t, order) => ({ id: t.id, projectId: id, order, name: t.name, s: t.s, e: t.e, owner: t.owner, done: t.done, pre: t.pre.join(",") })) }),
  ]);
  return NextResponse.json({ ok: true, count: tasks.length });
});
