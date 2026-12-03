import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { completeMechStage, moveMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const Body = z
  .object({
    target: z.number().int().min(0).optional(),
    complete: z.boolean().optional(),
    force: z.boolean().optional(),
    reason: z.string().max(300).optional(),
  })
  .strict()
  .refine((b) => b.complete || b.target !== undefined, "請指定 target 或 complete");

// 移到某一關，或「完成目前關卡」。關卡沒通過回 409 與缺少的項目；force＋reason 可強制放行（會記錄）
export const POST = withMech<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const b = Body.parse(await readJson(req));
  const p = b.complete ? await completeMechStage(id, user.name, b) : await moveMechProject(id, b.target!, user.name, b);
  return NextResponse.json({ id: p.id, stage: p.stage, status: p.status });
});
