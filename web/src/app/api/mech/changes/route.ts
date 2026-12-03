import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { withMech } from "@/lib/mech/api";
import { addMechLog } from "@/lib/mech/service";
import { CHANGE_TYPES } from "@/lib/mech/defaults";
import { mechToday } from "@/lib/mech/service";

const Body = z
  .object({
    projectId: z.string().min(1),
    by: z.string().trim().min(1, "請填提出人").max(60),
    ctype: z.enum(CHANGE_TYPES as [string, ...string[]]).or(z.literal("")).default(""),
    content: z.string().trim().min(1, "請填變更內容").max(1000, "變更內容最多 1000 字"),
    reason: z.string().trim().min(1, "請填變更原因").max(1000, "變更原因最多 1000 字"),
    days: z.number().int("天數要是整數").min(0).max(3650).default(0),
    cost: z.number().int("成本要是整數").min(0).max(1_000_000_000).default(0),
    remold: z.enum(["是", "否"]).default("否"),
  })
  .strict();

async function freshNo() {
  const rows = await db.mechChange.findMany({ select: { no: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(/(\d+)$/.exec(r.no)?.[1] ?? 0)), 0);
  return `CR-${String(max + 1).padStart(3, "0")}`;
}

export const POST = withMech(async (user, req) => {
  const b = Body.parse(await readJson(req));
  if (!(await db.mechProject.findUnique({ where: { id: b.projectId }, select: { id: true } }))) throw new PermissionError("找不到這個專案", 404);
  // 編號撞號（同時有人送出）就重試
  for (let i = 0; i < 5; i++) {
    try {
      const c = await db.mechChange.create({ data: { ...b, no: await freshNo(), date: mechToday() } });
      await addMechLog(b.projectId, `提出變更申請 ${c.no}：${b.content}`, user.name);
      return NextResponse.json({ id: c.id, no: c.no }, { status: 201 });
    } catch (e) {
      if (i === 4 || (e as { code?: string }).code !== "P2002") throw e;
    }
  }
  throw new Error("unreachable");
});
