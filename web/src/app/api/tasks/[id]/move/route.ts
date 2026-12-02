import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { STATUSES } from "@/lib/db";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { moveTask } from "@/lib/tasks";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ status: z.enum(STATUSES), beforeId: z.string().min(1).nullish() }).strict();

// 看板拖曳：移到某一欄、放在 beforeId 這張卡片前面（不給＝放最下面）
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const body = Body.parse(await readJson(req));
  await moveTask(id, { status: body.status, beforeId: body.beforeId }, { userId: user.id, name: user.name });
  return NextResponse.json({ ok: true });
});
