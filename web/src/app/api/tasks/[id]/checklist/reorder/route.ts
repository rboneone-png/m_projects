import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { reorderItems } from "@/lib/checklist";

type Ctx = { params: Promise<{ id: string }> };

// 重新排序：{ ids: [全部項目 ID，依新順序] }
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const { ids } = z.object({ ids: z.array(z.string()).max(200) }).strict().parse(await readJson(req));
  await reorderItems(id, ids);
  return NextResponse.json({ ok: true });
});
